import { Injectable, signal } from '@angular/core';
import { Subject } from 'rxjs';

@Injectable({ providedIn: 'root' })
export class FirstCallProgressService {
  private readonly changed = new Subject<void>();
  private readonly revision = signal(0);
  readonly changes = this.changed.asObservable();
  readonly contactsRevision = this.revision.asReadonly();

  notifyChanged(): void {
    this.changed.next();
  }

  notifyContactsChanged(): void {
    this.revision.update((revision) => revision + 1);
    this.notifyChanged();
  }
}
