import { Component, OnInit, OnDestroy, signal, input, effect } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { VoiceNotesApi, VoiceNote } from '../api';

@Component({
  selector: 'app-voice-notes-list',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './voice-notes-list.html',
  styleUrl: './voice-notes-list.scss',
})
export class VoiceNotesListComponent implements OnInit, OnDestroy {
  latestNote = input<VoiceNote | null>(null);

  notes = signal<VoiceNote[]>([]);
  loadingNotes = signal(false);
  notesError = signal('');

  playingId = signal('');
  loadingAudioId = signal('');

  editingNote = signal<VoiceNote | null>(null);
  editText = signal('');
  savingEdit = signal(false);

  deletingId = signal('');

  private objectUrls = new Map<string, string>();
  private currentAudio: HTMLAudioElement | null = null;

  constructor(private voiceNotesApi: VoiceNotesApi) {
    effect(() => {
      const note = this.latestNote();
      if (note) {
        this.notes.update((list) => [note, ...list]);
      }
    });
  }

  ngOnInit(): void {
    this.loadNotes();
  }

  ngOnDestroy(): void {
    this.currentAudio?.pause();
    this.objectUrls.forEach((url) => URL.revokeObjectURL(url));
    this.objectUrls.clear();
  }

  // ── Notes list ────────────────────────────────────────────────────────────

  loadNotes(): void {
    this.loadingNotes.set(true);
    this.notesError.set('');

    this.voiceNotesApi.getNotes().subscribe({
      next: (list) => {
        this.notes.set(list);
        this.loadingNotes.set(false);
      },
      error: () => {
        this.notesError.set('Failed to load notes.');
        this.loadingNotes.set(false);
      },
    });
  }

  // ── Playback ──────────────────────────────────────────────────────────────

  playNote(note: VoiceNote): void {
    if (this.playingId() === note.id) {
      this.currentAudio?.pause();
      this.playingId.set('');
      return;
    }
    this.currentAudio?.pause();
    this.playingId.set(note.id);

    const cached = this.objectUrls.get(note.id);
    if (cached) {
      this.playFromUrl(note.id, cached);
      return;
    }

    this.loadingAudioId.set(note.id);
    this.voiceNotesApi.getAudioBlob(note.id).subscribe({
      next: (blob) => {
        const url = URL.createObjectURL(blob);
        this.objectUrls.set(note.id, url);
        this.loadingAudioId.set('');
        this.playFromUrl(note.id, url);
      },
      error: () => {
        this.loadingAudioId.set('');
        this.playingId.set('');
      },
    });
  }

  private playFromUrl(noteId: string, url: string): void {
    const audio = new Audio(url);
    audio.onended = () => this.playingId.set('');
    audio.play();
    this.currentAudio = audio;
    this.playingId.set(noteId);
  }

  // ── Edit ──────────────────────────────────────────────────────────────────

  openEdit(note: VoiceNote): void {
    this.editingNote.set(note);
    this.editText.set(note.transcription);
  }

  closeEdit(): void {
    this.editingNote.set(null);
    this.editText.set('');
  }

  saveEdit(): void {
    const note = this.editingNote();
    if (!note) return;
    this.savingEdit.set(true);

    this.voiceNotesApi.updateNote(note.id, this.editText()).subscribe({
      next: (updated) => {
        this.notes.update((list) => list.map((n) => (n.id === updated.id ? updated : n)));
        this.savingEdit.set(false);
        this.closeEdit();
      },
      error: () => {
        this.savingEdit.set(false);
      },
    });
  }

  // ── Delete ────────────────────────────────────────────────────────────────

  deleteNote(id: string): void {
    if (!confirm('Delete this voice note?')) return;
    this.deletingId.set(id);

    this.voiceNotesApi.deleteNote(id).subscribe({
      next: () => {
        this.notes.update((list) => list.filter((n) => n.id !== id));
        this.deletingId.set('');
      },
      error: () => {
        this.deletingId.set('');
      },
    });
  }

  formatDate(iso: string): string {
    return new Date(iso).toLocaleString(undefined, {
      dateStyle: 'medium',
      timeStyle: 'short',
    });
  }
}
