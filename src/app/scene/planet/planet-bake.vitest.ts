import {
  DataTexture,
  Mesh,
  NoColorSpace,
  RawShaderMaterial,
  RepeatWrapping,
  Scene,
  SRGBColorSpace,
  type Texture,
  WebGLRenderer,
  WebGLRenderTarget,
} from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PlanetLodPreset } from '../../model/planet/planet-texture';
import { bakePlanetTextures, bakePlanetTexturesAsync, supportsGpuBake } from './planet-bake';

/** Keeps these tests off the multi-second 2048x1024 L0/L1 raster; PLANET_LOD sizes are asserted in the model suite. */
const NORMAL_PRESET: PlanetLodPreset = {
  width: 64,
  height: 32,
  includeNormal: true,
  includeMaterial: true,
  normalScale: 0.5,
};

interface TextureImage {
  width: number;
  height: number;
  data: Uint8ClampedArray;
}

/** three types `Texture.image` as unknown; the CPU path always yields raw pixel data. */
function imageOf(texture: Texture): TextureImage {
  return texture.image as TextureImage;
}

const originalWebGL2 = (globalThis as Record<string, unknown>)['WebGL2RenderingContext'];

afterEach(() => {
  vi.restoreAllMocks();
  (globalThis as Record<string, unknown>)['WebGL2RenderingContext'] = originalWebGL2;
});

describe('planet GPU bake scheduling', () => {
  function rendererFixture() {
    class FakeWebGL2Context {}
    (globalThis as Record<string, unknown>)['WebGL2RenderingContext'] = FakeWebGL2Context;
    const renderer = Object.create(WebGLRenderer.prototype) as WebGLRenderer;
    renderer.getContext = vi
      .fn<WebGLRenderer['getContext']>()
      .mockReturnValue(Object.create(FakeWebGL2Context.prototype) as WebGL2RenderingContext);
    const previousTarget = new WebGLRenderTarget(1, 1);
    renderer.getRenderTarget = vi.fn(() => previousTarget);
    const setTarget = (renderer.setRenderTarget = vi.fn<WebGLRenderer['setRenderTarget']>());
    const render = (renderer.render = vi.fn<WebGLRenderer['render']>());
    renderer.compileAsync = vi.fn<WebGLRenderer['compileAsync']>();
    return { renderer, previousTarget, setTarget, render };
  }

  it('waits for compilation and reuses the program across all lava texture passes', async () => {
    const { renderer, previousTarget, setTarget, render } = rendererFixture();
    let finishCompilation!: () => void;
    const compile = vi.spyOn(renderer, 'compileAsync').mockImplementation(
      () =>
        new Promise((resolve) => {
          finishCompilation = () => resolve(new Scene());
        }),
    );
    const passes: { material: RawShaderMaterial; mode: number; texel: number[] }[] = [];
    render.mockImplementation((object) => {
      if (!(object instanceof Scene)) throw new Error('Expected bake scene');
      const mesh = object.children[0];
      if (!(mesh instanceof Mesh) || !(mesh.material instanceof RawShaderMaterial)) {
        throw new Error('Expected bake material');
      }
      passes.push({
        material: mesh.material,
        mode: mesh.material.uniforms['uMode'].value,
        texel: [...mesh.material.uniforms['uTexel'].value],
      });
    });
    const baking = bakePlanetTexturesAsync({
      bodyId: 'lava-gpu',
      surfaceArchetype: 'lava',
      preset: NORMAL_PRESET,
      renderer,
    });
    expect(compile).not.toHaveBeenCalled();
    await vi.waitFor(() => expect(compile).toHaveBeenCalledOnce());
    expect(render).not.toHaveBeenCalled();
    finishCompilation();
    const result = await baking;
    expect(passes).toHaveLength(4);
    expect(new Set(passes.map((pass) => pass.material)).size).toBe(1);
    expect(new Set(passes.map((pass) => pass.mode)).size).toBe(4);
    expect(passes.map((pass) => pass.texel)).toEqual([
      [1 / 64, 1 / 32],
      [1 / 64, 1 / 32],
      [1 / 32, 1 / 16],
      [1 / 32, 1 / 16],
    ]);
    expect(setTarget).toHaveBeenLastCalledWith(previousTarget);
    expect(result.emissive).toBeDefined();
    result.dispose();
    previousTarget.dispose();
  });

  it('releases completed targets and restores the renderer if a later pass fails', () => {
    const { renderer, previousTarget, setTarget, render } = rendererFixture();
    const dispose = vi.spyOn(WebGLRenderTarget.prototype, 'dispose');
    render
      .mockImplementationOnce(() => {})
      .mockImplementationOnce(() => {
        throw new Error('GPU draw failed');
      });
    expect(() =>
      bakePlanetTextures({
        bodyId: 'failed-gpu',
        preset: NORMAL_PRESET,
        renderer,
      }),
    ).toThrow('GPU draw failed');
    expect(dispose).toHaveBeenCalledTimes(2);
    expect(setTarget).toHaveBeenLastCalledWith(previousTarget);
    previousTarget.dispose();
  });
});

describe('planet bake capability detection', () => {
  it('reports no GPU support without a renderer', () => {
    expect(supportsGpuBake(undefined)).toBe(false);
    expect(supportsGpuBake(null)).toBe(false);
  });

  it('reports no GPU support when the context is not WebGL2', () => {
    class FakeWebGL2Context {}
    (globalThis as Record<string, unknown>)['WebGL2RenderingContext'] = FakeWebGL2Context;
    const renderer = { getContext: () => ({}) } as never;

    expect(supportsGpuBake(renderer)).toBe(false);
  });

  it('reports GPU support for a WebGL2 context', () => {
    class FakeWebGL2Context {}
    (globalThis as Record<string, unknown>)['WebGL2RenderingContext'] = FakeWebGL2Context;
    const renderer = { getContext: () => new FakeWebGL2Context() } as never;

    expect(supportsGpuBake(renderer)).toBe(true);
  });
});

describe('planet bake CPU fallback', () => {
  it('creates and disposes lava emissive maps but omits them for ocean surfaces', () => {
    const lava = bakePlanetTextures({
      bodyId: 'lava-bake',
      surfaceArchetype: 'lava',
      preset: NORMAL_PRESET,
    });
    const emissive = lava.emissive;
    if (!emissive) throw new Error('Expected lava emissive texture');
    let activePixels = 0;
    for (let offset = 0; offset < imageOf(emissive).data.length; offset += 4) {
      if (imageOf(emissive).data[offset] > 0) activePixels += 1;
    }
    const disposeEmissive = vi.spyOn(emissive, 'dispose');

    const ocean = bakePlanetTextures({
      bodyId: 'ocean-bake',
      surfaceArchetype: 'ocean',
      preset: NORMAL_PRESET,
    });
    const disposeOceanAlbedo = vi.spyOn(ocean.albedo, 'dispose');

    expect(imageOf(emissive).width).toBe(64);
    expect(activePixels).toBeGreaterThan(0);
    expect(ocean.emissive).toBeUndefined();
    lava.dispose();
    ocean.dispose();
    expect(disposeEmissive).toHaveBeenCalledOnce();
    expect(disposeOceanAlbedo).toHaveBeenCalledOnce();
  });

  it.each(['icy-moon', 'rocky-moon'] as const)(
    'bakes %s albedo, relief and non-metallic material maps and releases them',
    (archetype) => {
      const result = bakePlanetTextures({ bodyId: 'moon-bake', surfaceArchetype: archetype, preset: NORMAL_PRESET });
      expect(result.climate.archetype).toBe(archetype);
      expect(result.source).toBe('cpu');
      expect(result.normal?.colorSpace).toBe(NoColorSpace);
      expect(result.material?.colorSpace).toBe(NoColorSpace);
      expect(imageOf(result.albedo).width).toBe(64);
      const explicit = bakePlanetTextures({ bodyId: 'moon-bake', archetype, preset: NORMAL_PRESET });
      expect(explicit.climate.seed).toBe(result.climate.seed);
      expect(imageOf(explicit.albedo).data).toEqual(imageOf(result.albedo).data);
      explicit.dispose();
      const textures = [result.albedo, result.normal, result.material];
      const disposed = textures.map((texture) => {
        if (!texture) throw new Error(`Expected ${archetype} detail texture`);
        return vi.spyOn(texture, 'dispose');
      });
      result.dispose();
      disposed.forEach((spy) => expect(spy).toHaveBeenCalledOnce());
    },
  );

  it('falls back to the CPU reference when WebGL2 is unavailable', () => {
    const result = bakePlanetTextures({ bodyId: 'fallback-body', tier: 'l0' });

    expect(result.source).toBe('cpu');
    expect(result.albedo).toBeInstanceOf(DataTexture);
    expect(imageOf(result.albedo).width).toBe(256);
    expect(imageOf(result.albedo).height).toBe(128);
    expect(result.normal).toBeUndefined();
    result.dispose();
  });

  it('configures the albedo texture for equirectangular sampling', () => {
    const result = bakePlanetTextures({ bodyId: 'sampling-body', tier: 'l0' });

    expect(result.albedo.colorSpace).toBe(SRGBColorSpace);
    expect(result.albedo.wrapS).toBe(RepeatWrapping);
    expect(result.albedo.generateMipmaps).toBe(true);
    result.dispose();
  });

  it('exposes the derived climate alongside the textures', () => {
    const result = bakePlanetTextures({ bodyId: 'climate-body', tier: 'l0' });

    expect(result.climate.archetype).toBe('terran');
    expect(result.climate.seed).toBeGreaterThan(0);
    result.dispose();
  });

  it('is deterministic for a given body id', () => {
    const first = bakePlanetTextures({ bodyId: 'repeat-body', tier: 'l0' });
    const second = bakePlanetTextures({ bodyId: 'repeat-body', tier: 'l0' });

    expect(Array.from(imageOf(second.albedo).data)).toEqual(Array.from(imageOf(first.albedo).data));
    first.dispose();
    second.dispose();
  });

  it('releases both textures on dispose', () => {
    const result = bakePlanetTextures({ bodyId: 'dispose-body', preset: NORMAL_PRESET });
    const albedoSpy = vi.spyOn(result.albedo, 'dispose');
    const normalSpy = vi.spyOn(result.normal as DataTexture, 'dispose');

    result.dispose();

    expect(albedoSpy).toHaveBeenCalledOnce();
    expect(normalSpy).toHaveBeenCalledOnce();
  });

  it('bakes a half-resolution linear normal map when the preset asks for one', () => {
    const result = bakePlanetTextures({ bodyId: 'detail-body', preset: NORMAL_PRESET });
    const normal = result.normal;
    if (!normal) throw new Error('expected a normal map');

    expect(imageOf(result.albedo).width).toBe(64);
    expect(imageOf(normal).width).toBe(32);
    expect(imageOf(normal).height).toBe(16);
    expect(normal.colorSpace).toBe(NoColorSpace);
    result.dispose();
  });
});
