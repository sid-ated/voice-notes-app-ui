import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { RecorderComponent } from './recorder';
import { VoiceNotesApi, VoiceNote } from '../api';

const mockNote: VoiceNote = {
  id: 'note-1',
  createdAt: new Date().toISOString(),
  audioUrl: 'gs://bucket/test.webm',
  transcription: 'Hello world',
};

function buildApiMock() {
  return {
    transcribeNote: vi.fn().mockReturnValue(of({ voiceNoteId: 'note-1', transcription: 'Hello world' })),
    saveNote: vi.fn().mockReturnValue(of(mockNote)),
    getNotes: vi.fn().mockReturnValue(of([])),
    deleteNote: vi.fn().mockReturnValue(of(undefined)),
    updateNote: vi.fn().mockReturnValue(of(mockNote)),
    getAudioBlob: vi.fn().mockReturnValue(of(new Blob())),
  };
}

function setupBrowserMocks() {
  const tracks = [{ stop: vi.fn() }];
  const mediaRecorderInstance = {
    start: vi.fn(),
    stop: vi.fn(function(this: any) { this.onstop?.(); }),
    ondataavailable: null as ((e: BlobEvent) => void) | null,
    onstop: null as (() => void) | null,
  };

  // MediaRecorder must be a regular function for `new` to work
  (globalThis as any).MediaRecorder = function() { return mediaRecorderInstance; };

  Object.defineProperty(navigator, 'mediaDevices', {
    writable: true,
    configurable: true,
    value: {
      getUserMedia: vi.fn().mockResolvedValue({ getTracks: () => tracks }),
    },
  });

  Object.defineProperty(navigator, 'permissions', {
    writable: true,
    configurable: true,
    value: { query: vi.fn().mockResolvedValue({ state: 'prompt', onchange: null }) },
  });

  return mediaRecorderInstance;
}

describe('RecorderComponent', () => {
  let api: ReturnType<typeof buildApiMock>;

  beforeEach(async () => {
    api = buildApiMock();
    setupBrowserMocks();

    await TestBed.configureTestingModule({
      imports: [RecorderComponent],
      providers: [{ provide: VoiceNotesApi, useValue: api }],
    }).compileComponents();
  });

  it('should create', () => {
    const { componentInstance: comp } = TestBed.createComponent(RecorderComponent);
    expect(comp).toBeTruthy();
  });

  it('should start in idle state', () => {
    const { componentInstance: comp } = TestBed.createComponent(RecorderComponent);
    expect(comp.recordingState()).toBe('idle');
    expect(comp.recordingSeconds()).toBe(0);
    expect(comp.previewUrl()).toBe('');
  });

  it('should transition to recording state when startRecording succeeds', async () => {
    const { componentInstance: comp } = TestBed.createComponent(RecorderComponent);
    await comp.startRecording();
    expect(comp.recordingState()).toBe('recording');
    comp['stopTimer']();
  });

  it('should increment timer while recording', async () => {
    vi.useFakeTimers();
    const { componentInstance: comp } = TestBed.createComponent(RecorderComponent);
    await comp.startRecording();
    vi.advanceTimersByTime(3000);
    expect(comp.recordingSeconds()).toBe(3);
    comp['stopTimer']();
    vi.useRealTimers();
  });

  it('should transition to recorded state when stopRecording is called', async () => {
    const { componentInstance: comp } = TestBed.createComponent(RecorderComponent);
    await comp.startRecording();
    comp.stopRecording();
    expect(comp.recordingState()).toBe('recorded');
  });

  it('should reset to idle when discardRecording is called', async () => {
    const { componentInstance: comp } = TestBed.createComponent(RecorderComponent);
    await comp.startRecording();
    comp.stopRecording();
    comp.discardRecording();
    expect(comp.recordingState()).toBe('idle');
    expect(comp.transcription()).toBe('');
    expect(comp.voiceNoteId()).toBe('');
  });

  it('should disable start button when micPermission is denied', () => {
    const fixture = TestBed.createComponent(RecorderComponent);
    fixture.componentInstance.micPermission.set('denied');
    fixture.detectChanges();
    const btn: HTMLButtonElement = fixture.nativeElement.querySelector('[aria-label="Start recording"]');
    expect(btn?.disabled).toBe(true);
  });

  it('should show mic denied message when permission is denied', () => {
    const fixture = TestBed.createComponent(RecorderComponent);
    fixture.componentInstance.micPermission.set('denied');
    fixture.detectChanges();
    const msg = fixture.nativeElement.querySelector('.mic-denied-msg');
    expect(msg).toBeTruthy();
  });

  it('should not show mic denied message when permission is granted', () => {
    const fixture = TestBed.createComponent(RecorderComponent);
    fixture.componentInstance.micPermission.set('granted');
    fixture.detectChanges();
    const msg = fixture.nativeElement.querySelector('.mic-denied-msg');
    expect(msg).toBeNull();
  });

  it('should show mic prompt banner when permission is unknown', () => {
    const fixture = TestBed.createComponent(RecorderComponent);
    fixture.componentInstance.micPermission.set('unknown');
    fixture.detectChanges();
    const banner = fixture.nativeElement.querySelector('.mic-prompt');
    expect(banner).toBeTruthy();
  });

  it('should hide mic prompt banner when permission is granted', () => {
    const fixture = TestBed.createComponent(RecorderComponent);
    fixture.componentInstance.micPermission.set('granted');
    fixture.detectChanges();
    const banner = fixture.nativeElement.querySelector('.mic-prompt');
    expect(banner).toBeNull();
  });

  // of() is synchronous — no need to await
  it('should call transcribeNote API and set voiceNoteId on success', () => {
    const { componentInstance: comp } = TestBed.createComponent(RecorderComponent);
    comp['recordedBlob'] = new Blob();
    comp.recordingState.set('recorded');
    comp.transcribeNote();
    expect(comp.voiceNoteId()).toBe('note-1');
    expect(comp.transcription()).toBe('Hello world');
    expect(comp.transcribing()).toBe(false);
  });

  it('should set transcribeError on API failure', () => {
    api.transcribeNote.mockReturnValue(throwError(() => new Error('fail')));
    const { componentInstance: comp } = TestBed.createComponent(RecorderComponent);
    comp['recordedBlob'] = new Blob();
    comp.recordingState.set('recorded');
    comp.transcribeNote();
    expect(comp.transcribeError()).toBeTruthy();
    expect(comp.transcribing()).toBe(false);
  });

  it('should emit noteSaved and reset to idle when saveNote succeeds', () => {
    const { componentInstance: comp } = TestBed.createComponent(RecorderComponent);
    comp.voiceNoteId.set('note-1');
    comp.transcription.set('Hello world');

    const emitted: VoiceNote[] = [];
    comp.noteSaved.subscribe((n: VoiceNote) => emitted.push(n));

    comp.saveNote();

    expect(emitted.length).toBe(1);
    expect(emitted[0].id).toBe('note-1');
    expect(comp.recordingState()).toBe('idle');
  });

  it('should format recording label as mm:ss', () => {
    const { componentInstance: comp } = TestBed.createComponent(RecorderComponent);
    comp.recordingSeconds.set(65);
    expect(comp.recordingLabel()).toBe('01:05');
  });

  it('should set micPermission to granted after requestMicAccess succeeds', async () => {
    const { componentInstance: comp } = TestBed.createComponent(RecorderComponent);
    comp.micPermission.set('prompt');
    await comp.requestMicAccess();
    expect(comp.micPermission()).toBe('granted');
    expect(comp.requestingMicAccess()).toBe(false);
  });
});
