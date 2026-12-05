import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

// ════════════════════════════════════════════════════════════════════════════
// Saisie d'une année passée pour une classe : seuls les élèves qui ont
// quelque chose à saisir sont listés (ceux qui ont vécu l'année dans SenClass
// sont repris des bulletins) ; la note tapée part toute seule, sans bouton.
// ════════════════════════════════════════════════════════════════════════════

vi.mock('@/hooks/use-toast', () => ({ toast: vi.fn() }));
vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ school: { id: 'ecole', name: 'Lycée', beta_testeur: true, settings: {} } }),
}));
vi.mock('@/lib/modeGestion', () => ({ accesExamensNationaux: () => true }));
vi.mock('@/contexts/SchoolContext', () => ({ useSchool: () => ({ classes: [], filieres: [] }) }));
vi.mock('@/lib/examensProgramme', () => ({
  programmesDuNiveau: () => [{ cle: 'p', libelle: '2nde S', matieres: [{ matiere: 'Maths', coefficient: 5 }] }],
  programmeProbable: (p: unknown[]) => p[0],
}));

import { anneeVide, type AnneeCursus } from '@/lib/examens';
import type { InfosCandidat } from '@/components/examens/infosCandidat';

const enregistrerAnnees = vi.fn().mockResolvedValue(undefined);
const session = { id: 's', type: 'bac', anneeScolaire: '2026-2027', nom: 'Bac 2027', verrouillee: false, createdAt: '', reglages: { examensBlancs: [], pieces: [] } };
vi.mock('@/hooks/useExamensNationaux', () => ({
  useSessionExamen: () => ({ session, candidats: [], cursus: new Map(), loading: false, cursusLoading: false, enregistrerAnnees }),
}));

const deSenclass: AnneeCursus = { ...anneeVide({ anneeScolaire: '2024-2025', niveau: '2nde', nbPeriodes: 2, matieres: [{ matiere: 'Maths', coefficient: 5 }] }), source: 'senclass' };
deSenclass.matieres[0].notes[0].note = 13;

const eleve = (id: string, nom: string, annee?: AnneeCursus): InfosCandidat => ({
  candidat: { id, sessionId: 's', studentProfileId: `pr-${id}`, pieces: [] } as InfosCandidat['candidat'],
  nom, prenoms: 'Awa', matricule: `M${id}`, classId: 'c1', classe: 'Tle S1',
  lignes: [{ niveau: '2nde', annee, etat: annee ? 'notes' : 'manquante' }],
});
let infos = new Map<string, InfosCandidat>();
vi.mock('@/components/examens/infosCandidat', async (orig) => ({
  ...(await orig<object>()),
  useInfosCandidats: () => infos,
}));

import SaisieAnneeClasse from './SaisieAnneeClasse';

const afficher = () => render(
  <MemoryRouter initialEntries={['/examens/s/dossiers/c1/2nde']}>
    <Routes><Route path="/examens/:sessionId/dossiers/:classId/:niveau" element={<SaisieAnneeClasse />} /></Routes>
  </MemoryRouter>,
);

beforeEach(() => { enregistrerAnnees.mockClear(); });

describe('Saisie des notes d\'une année passée', () => {
  it('l\'élève qui a fait sa 2nde dans SenClass n\'est pas à saisir', () => {
    infos = new Map([['a', eleve('a', 'DIOP', deSenclass)], ['b', eleve('b', 'FALL')]]);
    afficher();
    expect(screen.getByText('FALL')).toBeInTheDocument();
    expect(screen.queryByText('DIOP')).not.toBeInTheDocument();
    expect(screen.getByText(/1 élève/, { selector: 'strong' })).toBeInTheDocument();
    expect(screen.getByText(/1 élève à saisir/)).toBeInTheDocument();
  });

  it('une note tapée s\'enregistre toute seule', async () => {
    vi.useFakeTimers();
    infos = new Map([['b', eleve('b', 'FALL')]]);
    afficher();
    const [s1] = screen.getAllByPlaceholderText('-').filter(e => (e as HTMLInputElement).step === '0.25');
    fireEvent.change(s1, { target: { value: '14' } });
    await act(async () => { vi.advanceTimersByTime(900); });
    vi.useRealTimers();
    await waitFor(() => expect(enregistrerAnnees).toHaveBeenCalledTimes(1));
    const [{ studentProfileId, annee }] = enregistrerAnnees.mock.calls[0][0];
    expect(studentProfileId).toBe('pr-b');
    expect(annee.matieres.find((m: { matiere: string }) => m.matiere === 'Maths').notes[0].note).toBe(14);
    expect(annee.anneeScolaire).toBe('2024-2025');
  });

  it('une note hors de 0–20 est refusée', () => {
    infos = new Map([['b', eleve('b', 'FALL')]]);
    afficher();
    const [s1] = screen.getAllByPlaceholderText('-').filter(e => (e as HTMLInputElement).step === '0.25');
    fireEvent.change(s1, { target: { value: '25' } });
    expect((s1 as HTMLInputElement).value).toBe('');
  });
});
