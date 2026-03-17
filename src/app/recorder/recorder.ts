import { Component, OnInit, OnDestroy, signal, computed, output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { VoiceNotesApi, VoiceNote } from '../api';

type RecordingState = 'idle' | 'recording' | 'recorded';

@Component({
  selector: 'app-recorder',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './recorder.html',
  styleUrl: './recorder.scss',
})
export class RecorderComponent implements OnInit, OnDestroy {
  noteSaved = output<VoiceNote>();

  recordingState = signal<RecordingState>('idle');
  recordingSeconds = signal(0);
  previewUrl = signal('');

  transcribing = signal(false);
  transcribeError = signal('');
  voiceNoteId = signal('');
  transcription = signal('');

  saving = signal(false);
  saveSuccess = signal(false);

  micPermission = signal<'granted' | 'denied' | 'prompt' | 'unknown'>('unknown');
  requestingMicAccess = signal(false);
  startingRecording = signal(false);
  private micPermissionStatus: PermissionStatus | null = null;

  private mediaRecorder: MediaRecorder | null = null;
  private audioChunks: Blob[] = [];
  private recordedBlob: Blob | null = null;
  private timerInterval: ReturnType<typeof setInterval> | null = null;

  readonly recordingLabel = computed(() => {
    const s = this.recordingSeconds();
    const m = Math.floor(s / 60).toString().padStart(2, '0');
    const sec = (s % 60).toString().padStart(2, '0');
    return `${m}:${sec}`;
  });

  constructor(private voiceNotesApi: VoiceNotesApi) {}

  ngOnInit(): void {
    this.checkMicPermission();
  }

  ngOnDestroy(): void {
    this.stopTimer();
    this.revokePreviewUrl();
    if (this.micPermissionStatus) {
      this.micPermissionStatus.onchange = null;
    }
  }

  // ── Mic permission ────────────────────────────────────────────────────────

  private async checkMicPermission(): Promise<void> {
    if (!navigator.permissions) return;
    try {
      const status = await navigator.permissions.query({ name: 'microphone' as PermissionName });
      this.micPermissionStatus = status;
      this.micPermission.set(status.state as 'granted' | 'denied' | 'prompt');
      status.onchange = () => {
        this.micPermission.set(status.state as 'granted' | 'denied' | 'prompt');
      };
    } catch {
      // Browser doesn't support querying microphone permission — leave as 'unknown'
    }
  }

  // ── Mic access request ────────────────────────────────────────────────────

  async requestMicAccess(): Promise<void> {
    this.requestingMicAccess.set(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      stream.getTracks().forEach((t) => t.stop());
      this.micPermission.set('granted');
    } catch {
      this.micPermission.set('denied');
    } finally {
      this.requestingMicAccess.set(false);
    }
  }

  // ── Recording ─────────────────────────────────────────────────────────────

  async startRecording(): Promise<void> {
    if (this.startingRecording()) return;
    this.startingRecording.set(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      this.audioChunks = [];
      this.mediaRecorder = new MediaRecorder(stream);

      this.mediaRecorder.ondataavailable = (e) => {
        if (e.data.size > 0) this.audioChunks.push(e.data);
      };

      this.mediaRecorder.onstop = () => {
        this.recordedBlob = new Blob(this.audioChunks, { type: 'audio/webm' });
        stream.getTracks().forEach((t) => t.stop());
        this.revokePreviewUrl();
        this.previewUrl.set(URL.createObjectURL(this.recordedBlob));
      };

      this.mediaRecorder.start(250);
      this.recordingState.set('recording');
      this.recordingSeconds.set(0);
      this.startTimer();
    } catch {
      alert('Microphone access denied. Please allow microphone access and try again.');
    } finally {
      this.startingRecording.set(false);
    }
  }

  stopRecording(): void {
    this.mediaRecorder?.stop();
    this.stopTimer();
    this.recordingState.set('recorded');
    this.voiceNoteId.set('');
    this.transcription.set('');
    this.transcribeError.set('');
    this.saveSuccess.set(false);
  }

  discardRecording(): void {
    this.recordedBlob = null;
    this.revokePreviewUrl();
    this.recordingState.set('idle');
    this.voiceNoteId.set('');
    this.transcription.set('');
    this.transcribeError.set('');
    this.saveSuccess.set(false);
  }

  private revokePreviewUrl(): void {
    const url = this.previewUrl();
    if (url) {
      URL.revokeObjectURL(url);
      this.previewUrl.set('');
    }
  }

  private startTimer(): void {
    this.stopTimer();
    this.timerInterval = setInterval(() => {
      this.recordingSeconds.update((s) => s + 1);
    }, 1000);
  }

  private stopTimer(): void {
    if (this.timerInterval) {
      clearInterval(this.timerInterval);
      this.timerInterval = null;
    }
  }

  // ── Audio preview ─────────────────────────────────────────────────────────

  // MediaRecorder does not write duration into the WebM container header, so
  // the <audio> element reports Infinity until it scans the whole file.
  // Seeking past the end forces the browser to discover the real duration immediately.
  onPreviewMetadataLoaded(event: Event): void {
    const audio = event.target as HTMLAudioElement;
    if (audio.duration === Infinity) {
      const onTimeUpdate = () => {
        if (audio.duration !== Infinity) {
          audio.removeEventListener('timeupdate', onTimeUpdate);
          audio.currentTime = 0;
        }
      };
      audio.addEventListener('timeupdate', onTimeUpdate);
      audio.currentTime = 1e101;
    }
  }

  // ── Transcribe ────────────────────────────────────────────────────────────

  transcribeNote(): void {
    if (!this.recordedBlob) return;
    this.transcribing.set(true);
    this.transcribeError.set('');

    this.voiceNotesApi.transcribeNote(this.recordedBlob).subscribe({
      next: (res) => {
        this.voiceNoteId.set(res.voiceNoteId);
        this.transcription.set(res.transcription);
        this.transcribing.set(false);
      },
      error: () => {
        this.transcribeError.set('Transcription failed. Please try again.');
        this.transcribing.set(false);
      },
    });
  }

  // ── Save ──────────────────────────────────────────────────────────────────

  saveNote(): void {
    if (!this.voiceNoteId()) return;
    this.saving.set(true);
    this.saveSuccess.set(false);

    this.voiceNotesApi.saveNote({ voiceNoteId: this.voiceNoteId(), transcription: this.transcription() }).subscribe({
      next: (note) => {
        this.saving.set(false);
        this.saveSuccess.set(true);
        this.noteSaved.emit(note);
        this.discardRecording();
      },
      error: () => {
        this.saving.set(false);
      },
    });
  }
}
