import { TestBed } from '@angular/core/testing';
import { NEVER, of, throwError } from 'rxjs';
import { VoiceNotesListComponent } from './voice-notes-list';
import { VoiceNotesApi, VoiceNote } from '../api';

const mockNotes: VoiceNote[] = [
  { id: '1', createdAt: '2026-03-18T10:00:00Z', audioUrl: 'gs://b/1.webm', transcription: 'First note' },
  { id: '2', createdAt: '2026-03-18T11:00:00Z', audioUrl: 'gs://b/2.webm', transcription: 'Second note' },
];

function buildApiMock(overrides: Partial<Record<string, any>> = {}) {
  return {
    getNotes: vi.fn().mockReturnValue(of(mockNotes)),
    deleteNote: vi.fn().mockReturnValue(of(undefined)),
    updateNote: vi.fn().mockReturnValue(of({ ...mockNotes[0], transcription: 'Updated' })),
    getAudioBlob: vi.fn().mockReturnValue(of(new Blob(['audio'], { type: 'audio/webm' }))),
    ...overrides,
  };
}

function setupAudioMocks() {
  (globalThis as any).URL = {
    createObjectURL: vi.fn().mockReturnValue('blob:mock-url'),
    revokeObjectURL: vi.fn(),
  };
  // Audio constructor mock — must be a regular function so `new Audio()` works
  (globalThis as any).Audio = function() {
    return { play: vi.fn().mockResolvedValue(undefined), pause: vi.fn(), onended: null };
  };
}

describe('VoiceNotesListComponent', () => {
  let api: ReturnType<typeof buildApiMock>;

  beforeEach(async () => {
    api = buildApiMock();
    setupAudioMocks();

    await TestBed.configureTestingModule({
      imports: [VoiceNotesListComponent],
      providers: [{ provide: VoiceNotesApi, useValue: api }],
    }).compileComponents();
  });

  it('should create', () => {
    const { componentInstance: comp } = TestBed.createComponent(VoiceNotesListComponent);
    expect(comp).toBeTruthy();
  });

  // of() is synchronous — results are available immediately
  it('should load notes on init', () => {
    const { componentInstance: comp } = TestBed.createComponent(VoiceNotesListComponent);
    comp.ngOnInit();
    expect(api.getNotes).toHaveBeenCalled();
    expect(comp.notes().length).toBe(2);
  });

  it('should show loading state while fetching', () => {
    api.getNotes.mockReturnValue(NEVER); // never completes — keeps loadingNotes true
    const fixture = TestBed.createComponent(VoiceNotesListComponent);
    fixture.detectChanges(); // triggers ngOnInit → loadNotes() → loadingNotes stays true
    const msg = fixture.nativeElement.querySelector('.state-msg');
    expect(msg?.textContent?.trim()).toContain('Loading');
  });

  it('should show error message when loading fails', () => {
    api.getNotes.mockReturnValue(throwError(() => new Error('network error')));
    const fixture = TestBed.createComponent(VoiceNotesListComponent);
    fixture.componentInstance.ngOnInit();
    fixture.detectChanges();
    expect(fixture.componentInstance.notesError()).toBeTruthy();
  });

  it('should show empty state when notes list is empty', () => {
    api.getNotes.mockReturnValue(of([]));
    const fixture = TestBed.createComponent(VoiceNotesListComponent);
    fixture.componentInstance.ngOnInit();
    fixture.detectChanges();
    const empty = fixture.nativeElement.querySelector('.empty-state');
    expect(empty).toBeTruthy();
  });

  it('should render notes in the list', () => {
    const fixture = TestBed.createComponent(VoiceNotesListComponent);
    fixture.componentInstance.ngOnInit();
    fixture.detectChanges();
    const items = fixture.nativeElement.querySelectorAll('.note-row');
    expect(items.length).toBe(2);
  });

  it('should prepend note when latestNote input changes', () => {
    const fixture = TestBed.createComponent(VoiceNotesListComponent);
    fixture.componentInstance.ngOnInit();

    const newNote: VoiceNote = { id: '3', createdAt: new Date().toISOString(), audioUrl: '', transcription: 'New' };
    fixture.componentRef.setInput('latestNote', newNote);
    fixture.detectChanges(); // effect() runs during change detection

    expect(fixture.componentInstance.notes()[0].id).toBe('3');
    expect(fixture.componentInstance.notes().length).toBe(3);
  });

  it('should not add null latestNote to the list', () => {
    const fixture = TestBed.createComponent(VoiceNotesListComponent);
    fixture.componentInstance.ngOnInit();
    fixture.componentRef.setInput('latestNote', null);
    expect(fixture.componentInstance.notes().length).toBe(2);
  });

  it('should remove note from list after deleteNote succeeds', () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    const fixture = TestBed.createComponent(VoiceNotesListComponent);
    fixture.componentInstance.ngOnInit();

    fixture.componentInstance.deleteNote('1');

    expect(fixture.componentInstance.notes().length).toBe(1);
    expect(fixture.componentInstance.notes()[0].id).toBe('2');
  });

  it('should not delete if confirm is cancelled', () => {
    vi.spyOn(window, 'confirm').mockReturnValue(false);
    const fixture = TestBed.createComponent(VoiceNotesListComponent);
    fixture.componentInstance.ngOnInit();

    fixture.componentInstance.deleteNote('1');

    expect(api.deleteNote).not.toHaveBeenCalled();
    expect(fixture.componentInstance.notes().length).toBe(2);
  });

  it('should open edit modal with note data', () => {
    const { componentInstance: comp } = TestBed.createComponent(VoiceNotesListComponent);
    comp.openEdit(mockNotes[0]);
    expect(comp.editingNote()?.id).toBe('1');
    expect(comp.editText()).toBe('First note');
  });

  it('should clear edit state on closeEdit', () => {
    const { componentInstance: comp } = TestBed.createComponent(VoiceNotesListComponent);
    comp.editingNote.set(mockNotes[0]);
    comp.editText.set('test');
    comp.closeEdit();
    expect(comp.editingNote()).toBeNull();
    expect(comp.editText()).toBe('');
  });

  it('should update note in list after saveEdit succeeds', () => {
    const fixture = TestBed.createComponent(VoiceNotesListComponent);
    fixture.componentInstance.ngOnInit();
    fixture.componentInstance.openEdit(mockNotes[0]);
    fixture.componentInstance.editText.set('Updated');

    fixture.componentInstance.saveEdit();

    const updated = fixture.componentInstance.notes().find((n) => n.id === '1');
    expect(updated?.transcription).toBe('Updated');
    expect(fixture.componentInstance.editingNote()).toBeNull();
  });

  it('should set playingId and load audio when playNote is called', () => {
    const fixture = TestBed.createComponent(VoiceNotesListComponent);
    fixture.componentInstance.ngOnInit();

    fixture.componentInstance.playNote(mockNotes[0]);

    expect(api.getAudioBlob).toHaveBeenCalledWith('1');
    expect(fixture.componentInstance.playingId()).toBe('1');
  });

  it('should pause and clear playingId when same note is clicked again', () => {
    const fixture = TestBed.createComponent(VoiceNotesListComponent);
    fixture.componentInstance.ngOnInit();

    fixture.componentInstance.playNote(mockNotes[0]);
    fixture.componentInstance.playNote(mockNotes[0]); // pause

    expect(fixture.componentInstance.playingId()).toBe('');
  });

  it('should use cached blob URL on second play', () => {
    const fixture = TestBed.createComponent(VoiceNotesListComponent);
    fixture.componentInstance.ngOnInit();

    fixture.componentInstance.playNote(mockNotes[0]);
    fixture.componentInstance.playNote(mockNotes[0]); // pause
    fixture.componentInstance.playNote(mockNotes[0]); // play again

    expect(api.getAudioBlob).toHaveBeenCalledTimes(1); // only fetched once
  });

  it('should format date correctly', () => {
    const { componentInstance: comp } = TestBed.createComponent(VoiceNotesListComponent);
    const formatted = comp.formatDate('2026-03-18T10:00:00Z');
    expect(typeof formatted).toBe('string');
    expect(formatted.length).toBeGreaterThan(0);
  });
});
