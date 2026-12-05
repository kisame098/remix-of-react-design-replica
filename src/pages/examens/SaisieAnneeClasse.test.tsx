import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

// ════════════════════════════════════════════════════════════════════════════
// Saisie d'une année passée, élève par élève : à gauche les élèves à saisir
// (ceux qui ont vécu l'année dans SenClass n'y sont pas), au centre le grand
// tableau de l'année de l'élève choisi, enregistré tout seul.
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

const enregistrerAnnee = vi.fn().mockResolvedValue(undefined);
const rechargerEleve = vi.fn().mockResolvedValue(undefined);
const session = { id: 's', type: 'bac', anneeScolaire: '2026-2027', nom: 'Bac 2027', verrouillee: false, createdAt: '', reglages: { examensBlancs: [], pieces: [] } };
vi.mock('@/hooks/useExamensNationaux', () => ({
  useSessionExamen: () => ({ session, candidats: [], cursus: new Map(), loading: false, cursusLoading: false, enregistrerAnnee, rechargerEleve }),
}));

const deSenclass: AnneeCursus = { ...anneeVide({ anneeScolaire: '2024-2025', niveau: '2nde', nbPeriodes: 2, matieres: [{ matiere: 'Maths', coefficient: 5 }] }), source: 'senclass' };
deSenclass.matieres[0].notes[0].note = 13;

const eleve = (id: string, nom: string, annee?: AnneeCursus, lignes?: InfosCandidat['lignes']): InfosCandidat => ({
  candidat: { id, sessionId: 's', studentProfileId: `pr-${id}`, pieces: [] } as InfosCandidat['candidat'],
  nom, prenoms: 'Awa', matricule: `M${id}`, classId: 'c1', classe: 'Tle S1',
  lignes: lignes ?? [{ niveau: '2nde', annee, etat: annee ? 'notes' : 'manquante' }],
});
let infos = new Map<string, InfosCandidat>();
vi.mock('@/components/examens/infosCandidat', async (orig) => ({
  ...(await orig<object>()),
  useInfosCandidats: () => infos,
}));

import SaisieAnneeClasse from './SaisieAnneeClasse';

const afficher = (adresse = '/examens/s/dossiers/c1/2nde') => render(
  <MemoryRouter initialEntries={[adresse]}>
    <Routes>
      <Route path="/examens/:sessionId/dossiers/:classId" element={<SaisieAnneeClasse />} />
      <Route path="/examens/:sessionId/dossiers/:classId/:niveau" element={<SaisieAnneeClasse />} />
    </Routes>
  </MemoryRouter>,
);
/** Les cases de la ligne d'une discipline : nom, coef, note S1, rang S1, note S2, rang S2, appréciation. */
const ligne = (matiere: string) => within(screen.getByDisplayValue(matiere).closest('tr')!).getAllByRole('textbox');

beforeEach(() => { enregistrerAnnee.mockClear(); rechargerEleve.mockClear(); });

describe('Saisie d\'une année passée, élève par élève', () => {
  it('à gauche, les élèves à saisir seulement ; le premier est ouvert', () => {
    infos = new Map([['a', eleve('a', 'DIOP', deSenclass)], ['b', eleve('b', 'FALL')], ['c', eleve('c', 'SOW')]]);
    afficher();
    expect(screen.getByRole('button', { name: /^FALL/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^SOW/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^DIOP/ })).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'FALL Awa' })).toBeInTheDocument();
    expect(screen.getByText(/1 élève/, { selector: 'strong' })).toBeInTheDocument();
  });

  it('recherche par nom ou matricule', () => {
    infos = new Map([['b', eleve('b', 'FALL')], ['c', eleve('c', 'SOW')]]);
    afficher();
    fireEvent.change(screen.getByPlaceholderText('Nom, prénom, matricule...'), { target: { value: 'Mc' } });
    expect(screen.queryByRole('button', { name: /^FALL/ })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^SOW/ })).toBeInTheDocument();
  });

  it('le grand tableau s\'enregistre tout seul : notes et rangs', async () => {
    vi.useFakeTimers();
    infos = new Map([['b', eleve('b', 'FALL')]]);
    afficher();
    const [, , s1, r1] = ligne('Maths');
    fireEvent.change(s1, { target: { value: '14' } });
    fireEvent.change(r1, { target: { value: '7' } });
    await act(async () => { vi.advanceTimersByTime(900); });
    vi.useRealTimers();
    await waitFor(() => expect(enregistrerAnnee).toHaveBeenCalledTimes(1));
    const [id, annee] = enregistrerAnnee.mock.calls[0];
    expect(id).toBe('pr-b');
    expect(annee.anneeScolaire).toBe('2024-2025');
    expect(annee.matieres[0].notes[0]).toMatchObject({ note: 14, rang: 7 });
    await waitFor(() => expect(rechargerEleve).toHaveBeenCalledWith('pr-b'));
  });

  it('en passant à l\'élève suivant, ce qui attend part tout de suite', async () => {
    infos = new Map([['b', eleve('b', 'FALL')], ['c', eleve('c', 'SOW')]]);
    afficher();
    fireEvent.change(ligne('Maths')[2], { target: { value: '11' } });
    fireEvent.click(screen.getByRole('button', { name: /Élève suivant : SOW/ }));
    await waitFor(() => expect(enregistrerAnnee).toHaveBeenCalledTimes(1));
    expect(enregistrerAnnee.mock.calls[0][0]).toBe('pr-b');
    expect(screen.getByRole('heading', { name: 'SOW Awa' })).toBeInTheDocument();
  });

  it('une note impossible n\'est pas enregistrée', async () => {
    vi.useFakeTimers();
    infos = new Map([['b', eleve('b', 'FALL')]]);
    afficher();
    fireEvent.change(ligne('Maths')[2], { target: { value: '25' } });
    await act(async () => { vi.advanceTimersByTime(900); });
    vi.useRealTimers();
    expect(screen.getByText('Case à corriger')).toBeInTheDocument();
    expect(enregistrerAnnee).not.toHaveBeenCalled();
  });

  it('ouverte depuis la carte de la classe : elle va droit à la première classe passée qui reste à saisir', () => {
    infos = new Map([['a', eleve('a', 'DIOP', deSenclass, [{ niveau: '2nde', annee: deSenclass, etat: 'notes' }, { niveau: '1ère', etat: 'manquante' }])]]);
    afficher('/examens/s/dossiers/c1');
    expect(screen.getByRole('combobox', { name: 'Année à saisir' })).toHaveTextContent('Classe de 1ère');
    expect(screen.getByRole('button', { name: /^DIOP/ })).toBeInTheDocument();
  });
});
