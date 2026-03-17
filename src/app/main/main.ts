import { Component, signal } from '@angular/core';
import { VoiceNote } from '../api';
import { AuthService } from '../auth.service';
import { RecorderComponent } from '../recorder/recorder';
import { VoiceNotesListComponent } from '../voice-notes-list/voice-notes-list';

@Component({
  selector: 'app-main',
  standalone: true,
  imports: [RecorderComponent, VoiceNotesListComponent],
  templateUrl: './main.html',
  styleUrl: './main.scss',
})
export class Main {
  get user() { return this.auth.user; }

  lastSavedNote = signal<VoiceNote | null>(null);

  constructor(private auth: AuthService) {}

  logout(): void {
    this.auth.logout();
  }

  onNoteSaved(note: VoiceNote): void {
    this.lastSavedNote.set(note);
  }
}
