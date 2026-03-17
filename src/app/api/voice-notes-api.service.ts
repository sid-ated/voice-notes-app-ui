import { Injectable } from '@angular/core';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Observable } from 'rxjs';
import { AuthService } from '../auth.service';
import { environment } from '../../environments/environment';

export interface TranscribeResponse {
  voiceNoteId: string;
  transcription: string;
}

export interface VoiceNote {
  id: string;
  createdAt: string;
  audioUrl: string;
  transcription: string;
}

export interface SaveNoteRequest {
  voiceNoteId: string;
  transcription: string;
}

@Injectable({ providedIn: 'root' })
export class VoiceNotesApi {
  private readonly BASE_URL = environment.apiBaseUrl;

  constructor(private http: HttpClient, private auth: AuthService) {}

  private headers(): HttpHeaders {
    const token = this.auth.getToken();
    return new HttpHeaders(token ? { Authorization: `Bearer ${token}` } : {});
  }

  transcribeNote(audioBlob: Blob): Observable<TranscribeResponse> {
    const form = new FormData();
    form.append('audio', audioBlob, 'recording.webm');
    return this.http.post<TranscribeResponse>(`${this.BASE_URL}/notes/transcribe`, form, {
      headers: this.headers(),
    });
  }

  saveNote(payload: SaveNoteRequest): Observable<VoiceNote> {
    return this.http.post<VoiceNote>(`${this.BASE_URL}/notes/save`, payload, {
      headers: this.headers(),
    });
  }

  getNotes(): Observable<VoiceNote[]> {
    return this.http.get<VoiceNote[]>(`${this.BASE_URL}/notes`, {
      headers: this.headers(),
    });
  }

  deleteNote(id: string): Observable<void> {
    return this.http.delete<void>(`${this.BASE_URL}/notes/${id}`, {
      headers: this.headers(),
    });
  }

  updateNote(id: string, transcription: string): Observable<VoiceNote> {
    return this.http.patch<VoiceNote>(
      `${this.BASE_URL}/notes/${id}`,
      { transcription },
      { headers: this.headers() }
    );
  }

  getAudioBlob(noteId: string): Observable<Blob> {
    return this.http.get(`${this.BASE_URL}/notes/${noteId}/audio`, {
      headers: this.headers(),
      responseType: 'blob',
    });
  }
}
