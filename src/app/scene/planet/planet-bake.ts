/**
 * Planet texture bake service.
 *
 * Prefers a GPU render-target bake and falls back to the CPU reference when
 * WebGL2 is unavailable. The splash already supports WebGL2-less environments,
 * so the fallback is a real runtime path rather than a test-only oracle.
 */
import {
  ClampToEdgeWrapping,
  DataTexture,
  GLSL3,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  NoColorSpace,
  OrthographicCamera,
  PlaneGeometry,
  RawShaderMaterial,
  RepeatWrapping,
  RGBAFormat,
  Scene,
  SRGBColorSpace,
  type Texture,
  UnsignedByteType,
  type WebGLRenderer,
  WebGLRenderTarget,
} from 'three';
import { derivePlanetClimate, type PlanetArchetype, type PlanetClimate } from '../../model/planet/planet-seed';
import {
  PLANET_LOD,
  type PlanetLodPreset,
  type PlanetLodTier,
  rasterizePlanet,
} from '../../model/planet/planet-texture';
import {
  buildPlanetShaderUniforms,
  PLANET_BAKE_MODE_ALBEDO,
  PLANET_BAKE_MODE_EMISSIVE,
  PLANET_BAKE_MODE_MATERIAL,
  PLANET_BAKE_MODE_NORMAL,
  PLANET_FRAGMENT_SHADER,
  PLANET_VERTEX_SHADER,
} from './planet-shader';

export type PlanetBakeSource = 'gpu' | 'cpu';

export interface PlanetBakeResult {
  albedo: Texture;
  emissive?: Texture;
  normal?: Texture;
  /** Roughness in green, metalness in blue. */
  material?: Texture;
  source: PlanetBakeSource;
  climate: PlanetClimate;
  dispose(): void;
}

export interface PlanetBakeOptions {
  bodyId: string;
  tier?: PlanetLodTier;
  /** Overrides the tier preset. Lets callers pick a bespoke size and keeps tests off the expensive L1 raster. */
  preset?: PlanetLodPreset;
  archetype?: PlanetArchetype;
  surfaceArchetype?: string;
  renderer?: WebGLRenderer | null;
}

export function supportsGpuBake(renderer?: WebGLRenderer | null): renderer is WebGLRenderer {
  if (!renderer) return false;
  if (typeof WebGL2RenderingContext === 'undefined') return false;

  const context = renderer.getContext?.();
  return context instanceof WebGL2RenderingContext;
}

function applyAlbedoSettings(texture: Texture): void {
  texture.colorSpace = SRGBColorSpace;
  texture.wrapS = RepeatWrapping;
  texture.wrapT = ClampToEdgeWrapping;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.magFilter = LinearFilter;
  texture.generateMipmaps = true;
}

/** Normal and roughness/metalness maps are data, not colour, so they must stay linear. */
function applyLinearSettings(texture: Texture): void {
  texture.colorSpace = NoColorSpace;
  texture.wrapS = RepeatWrapping;
  texture.wrapT = ClampToEdgeWrapping;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.magFilter = LinearFilter;
  texture.generateMipmaps = true;
}

function createPlanetPass(climate: PlanetClimate, preset: PlanetLodPreset) {
  const values = buildPlanetShaderUniforms(climate, PLANET_BAKE_MODE_ALBEDO, preset.width, preset.height);
  const material = new RawShaderMaterial({
    glslVersion: GLSL3,
    vertexShader: PLANET_VERTEX_SHADER,
    fragmentShader: PLANET_FRAGMENT_SHADER,
    uniforms: {
      uSeedLo: { value: values.uSeedLo },
      uSeedHi: { value: values.uSeedHi },
      uSeaLevel: { value: values.uSeaLevel },
      uOceanSpan: { value: values.uOceanSpan },
      uLandSpan: { value: values.uLandSpan },
      uIceLatitudeDeg: { value: values.uIceLatitudeDeg },
      uContinentFrequency: { value: values.uContinentFrequency },
      uWarpStrength: { value: values.uWarpStrength },
      uMountainAmplitude: { value: values.uMountainAmplitude },
      uAridity: { value: values.uAridity },
      uHueBias: { value: values.uHueBias },
      uMode: { value: values.uMode },
      uIcyMoon: { value: values.uIcyMoon },
      uRockyMoon: { value: values.uRockyMoon },
      uSuperEarth: { value: values.uSuperEarth },
      uLava: { value: values.uLava },
      uOcean: { value: values.uOcean },
      uTexel: { value: [values.uTexel[0], values.uTexel[1]] },
    },
  });

  const geometry = new PlaneGeometry(2, 2);
  const scene = new Scene();
  scene.add(new Mesh(geometry, material));
  const camera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  return {
    scene,
    camera,
    material,
    dispose: () => {
      geometry.dispose();
      material.dispose();
    },
  };
}

function renderPlanetPass(
  renderer: WebGLRenderer,
  pass: ReturnType<typeof createPlanetPass>,
  mode: number,
  width: number,
  height: number,
): WebGLRenderTarget {
  const target = new WebGLRenderTarget(width, height, {
    format: RGBAFormat,
    type: UnsignedByteType,
    depthBuffer: false,
    stencilBuffer: false,
    generateMipmaps: true,
    minFilter: LinearMipmapLinearFilter,
    magFilter: LinearFilter,
  });
  pass.material.uniforms['uMode'].value = mode;
  pass.material.uniforms['uTexel'].value = [1 / width, 1 / height];
  const previousTarget = renderer.getRenderTarget();
  try {
    renderer.setRenderTarget(target);
    renderer.render(pass.scene, pass.camera);
  } catch (error) {
    target.dispose();
    throw error;
  } finally {
    renderer.setRenderTarget(previousTarget);
  }

  return target;
}

function bakeOnGpu(
  renderer: WebGLRenderer,
  climate: PlanetClimate,
  preset: PlanetLodPreset,
  pass: ReturnType<typeof createPlanetPass>,
): PlanetBakeResult {
  const targets: WebGLRenderTarget[] = [];
  const render = (mode: number, width: number, height: number) => {
    const target = renderPlanetPass(renderer, pass, mode, width, height);
    targets.push(target);
    return target;
  };
  try {
    const albedoTarget = render(PLANET_BAKE_MODE_ALBEDO, preset.width, preset.height);
    applyAlbedoSettings(albedoTarget.texture);

    let emissiveTarget: WebGLRenderTarget | undefined;
    if (climate.archetype === 'lava') {
      emissiveTarget = render(PLANET_BAKE_MODE_EMISSIVE, preset.width, preset.height);
      applyAlbedoSettings(emissiveTarget.texture);
    }

    const detailWidth = Math.max(1, Math.round(preset.width * preset.normalScale));
    const detailHeight = Math.max(1, Math.round(preset.height * preset.normalScale));

    let normalTarget: WebGLRenderTarget | undefined;
    if (preset.includeNormal) {
      normalTarget = render(PLANET_BAKE_MODE_NORMAL, detailWidth, detailHeight);
      applyLinearSettings(normalTarget.texture);
    }

    let materialTarget: WebGLRenderTarget | undefined;
    if (preset.includeMaterial) {
      materialTarget = render(PLANET_BAKE_MODE_MATERIAL, detailWidth, detailHeight);
      applyLinearSettings(materialTarget.texture);
    }

    return {
      albedo: albedoTarget.texture,
      emissive: emissiveTarget?.texture,
      normal: normalTarget?.texture,
      material: materialTarget?.texture,
      source: 'gpu',
      climate,
      dispose: () => {
        albedoTarget.dispose();
        emissiveTarget?.dispose();
        normalTarget?.dispose();
        materialTarget?.dispose();
      },
    };
  } catch (error) {
    targets.forEach((target) => target.dispose());
    throw error;
  }
}

function bakeOnCpu(climate: PlanetClimate, preset: PlanetLodPreset): PlanetBakeResult {
  const raster = rasterizePlanet(climate, preset);

  const albedo = new DataTexture(raster.albedo, raster.width, raster.height, RGBAFormat, UnsignedByteType);
  applyAlbedoSettings(albedo);
  albedo.needsUpdate = true;

  let emissive: DataTexture | undefined;
  if (raster.emissive) {
    emissive = new DataTexture(raster.emissive, raster.width, raster.height, RGBAFormat, UnsignedByteType);
    applyAlbedoSettings(emissive);
    emissive.needsUpdate = true;
  }

  let normal: DataTexture | undefined;
  if (raster.normal && raster.normalWidth && raster.normalHeight) {
    normal = new DataTexture(raster.normal, raster.normalWidth, raster.normalHeight, RGBAFormat, UnsignedByteType);
    applyLinearSettings(normal);
    normal.needsUpdate = true;
  }

  let material: DataTexture | undefined;
  if (raster.material && raster.normalWidth && raster.normalHeight) {
    material = new DataTexture(raster.material, raster.normalWidth, raster.normalHeight, RGBAFormat, UnsignedByteType);
    applyLinearSettings(material);
    material.needsUpdate = true;
  }

  return {
    albedo,
    emissive,
    normal,
    material,
    source: 'cpu',
    climate,
    dispose: () => {
      albedo.dispose();
      emissive?.dispose();
      normal?.dispose();
      material?.dispose();
    },
  };
}

function resolveBakeOptions(options: PlanetBakeOptions) {
  const preset = options.preset ?? PLANET_LOD[options.tier ?? 'l0'];
  const archetype =
    options.archetype ??
    (options.surfaceArchetype === 'icy-moon' ||
    options.surfaceArchetype === 'rocky-moon' ||
    options.surfaceArchetype === 'super-earth' ||
    options.surfaceArchetype === 'lava' ||
    options.surfaceArchetype === 'ocean'
      ? options.surfaceArchetype
      : 'terran');
  const climate = derivePlanetClimate(options.bodyId, archetype, options.surfaceArchetype);

  return { climate, preset };
}

export function bakePlanetTextures(options: PlanetBakeOptions): PlanetBakeResult {
  const { climate, preset } = resolveBakeOptions(options);
  if (!supportsGpuBake(options.renderer)) return bakeOnCpu(climate, preset);
  const pass = createPlanetPass(climate, preset);
  try {
    return bakeOnGpu(options.renderer, climate, preset, pass);
  } finally {
    pass.dispose();
  }
}

/** Polls parallel shader compilation instead of blocking navigation on the first draw. */
export async function bakePlanetTexturesAsync(options: PlanetBakeOptions): Promise<PlanetBakeResult> {
  const { climate, preset } = resolveBakeOptions(options);
  if (!supportsGpuBake(options.renderer)) return bakeOnCpu(climate, preset);
  const pass = createPlanetPass(climate, preset);
  try {
    // Let route activation and its loading UI finish even without parallel compilation support.
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
    await options.renderer.compileAsync(pass.scene, pass.camera);
    return bakeOnGpu(options.renderer, climate, preset, pass);
  } finally {
    pass.dispose();
  }
}
