import { Component, signal } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { capturePartnerFromUrl } from './core/partner/partner-code';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet],
  templateUrl: './app.html',
  styleUrl: './app.scss'
})
export class App {
  protected readonly title = signal('ciftlik-projesi');

  constructor() {
    // Satış ortağı bağlantısı (odivon.com → ?partner=KOD): çiftlik sahibinin ilk girişine kadar saklanır.
    if (typeof window !== 'undefined') capturePartnerFromUrl(window.location.search);
  }
}
