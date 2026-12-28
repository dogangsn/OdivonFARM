import { Injectable } from '@angular/core';
import { FarmCrudService, where } from './farm-crud.service';
import { Treatment } from '../models/health.model';
import { Observable } from 'rxjs';

@Injectable({ providedIn: 'root' })
export class TreatmentService extends FarmCrudService<Treatment> {
  constructor() {
    super('treatments');
  }

  /** Güncel kayıtları doğrudan okur; `list()`ten farklı olarak hata olursa boş dönmez, fırlatır. */
  fetchAll(): Promise<Treatment[]> {
    return this.api.get<Treatment[]>(this.basePath);
  }

  forAnimal(animalId: string): Observable<Treatment[]> {
    return this.list(where('animalId', '==', animalId));
  }
}
