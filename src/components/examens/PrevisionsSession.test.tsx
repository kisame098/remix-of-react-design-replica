import { describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';

// ════════════════════════════════════════════════════════════════════════════
// Prévisions : le calcul tourne sur les notes de l'année, la liste va du plus
// fragile au plus solide, la fiche d'un élève dit quoi renforcer, et les
// réglages s'enregistrent dans la session.
// ════════════════════════════════════════════════════════════════════════════

vi.mock('@/hooks/use-toast', () => ({ toast: vi.fn() }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ school: { id: 'ecole' } }) }));
vi.mock('@/hooks/useExamensNationaux', () => ({ chargerResultatsPasses: vi.fn().mockResolvedValue([]) }));

const periode = { id: 's1', name: 'Semestre 1', type: 'semester', academicYearLabel: '2026-2027', ordering: 1, startDate: '2026-10-01', createdAt: new Date() };
const eleves = Array.from({ length: 8 }, (_, i) => ({ id: `ins${i}`, classId: 'tle', firstName: 'Awa', lastName: `NOM${i}` }));
const subjects = [
  { id: 'maths', name: 'Maths', coefficient: 5, classId: 'tle', periodId: 's1', ordering: 0, subjectType: 'obligatoire' },
  { id: 'philo', name: 'Philosophie', coefficient: 2, classId: 'tle', periodId: 's1', ordering: 1, subjectType: 'obligatoire' },
];
// NOM0 très faible, NOM7 très fort.
const grades = eleves.flatMap((e, i) => subjects.map(s => {
  const n = 4 + i * 1.7;
  return { id: `${e.id}${s.id}`, studentEnrollmentId: e.id, subjectId: s.id, devoir1: n, devoir2: n + 1, devoir3: n - 1, composition: n };
}));
const ecole = { students: eleves, subjects, grades, gradePeriods: [periode], getSubjectSettings: () => undefined };
vi.mock('@/contexts/SchoolContext', () => ({ useSchool: () => ecole }));

import { PrevisionsSession } from './PrevisionsSession';
import { REGLAGES_PREVISION_DEFAUT } from '@/lib/examensPrevision';
import type { SessionExamen } from '@/hooks/useExamensNationaux';
import type { DonneesSession, InfosCandidat } from './infosCandidat';

const session: SessionExamen = {
  id: 's', type: 'bac', anneeScolaire: '2026-2027', nom: 'Bac 2027', verrouillee: false, createdAt: '',
  reglages: { examensBlancs: [], pieces: [], prevision: REGLAGES_PREVISION_DEFAUT },
};
const infos = new Map<string, InfosCandidat>(eleves.map(e => [e.id, {
  candidat: { id: `c${e.id}`, sessionId: 's', studentProfileId: `p${e.id}`, studentEnrollmentId: e.id, pieces: [] } as unknown as InfosCandidat['candidat'],
  nom: e.lastName, prenoms: e.firstName, matricule: '', classId: 'tle', classe: 'Tle S1', lignes: [],
}]));
const modifierReglages = vi.fn().mockResolvedValue(undefined);
const donnees = { modifierReglages } as unknown as DonneesSession;

describe('Prévisions', () => {
  it('liste du plus fragile au plus solide, avec le taux attendu de la classe', async () => {
    render(<PrevisionsSession session={session} infos={infos} donnees={donnees} cursusLoading={false} />);
    await screen.findByText('Taux de réussite attendu');
    const lignes = screen.getAllByRole('row').slice(1);
    expect(within(lignes[0]).getByText('NOM0')).toBeInTheDocument();
    expect(within(lignes[lignes.length - 1]).getByText('NOM7')).toBeInTheDocument();
    expect(within(lignes[0]).getByText('En danger')).toBeInTheDocument();
  });

  it('la fiche d\'un élève dit sur quoi repose l\'estimation', async () => {
    render(<PrevisionsSession session={session} infos={infos} donnees={donnees} cursusLoading={false} />);
    fireEvent.click(await screen.findByText('NOM3'));
    const fiche = await screen.findByRole('dialog');
    expect(within(fiche).getByText(/Repose sur 8 notes dans 2 matières/)).toBeInTheDocument();
    // Un seul tableau : niveau et note à viser ; plus de colonne « Cette note est ».
    expect(within(fiche).getAllByRole('table')).toHaveLength(1);
    expect(within(fiche).getByText(/^Objectif : /)).toBeInTheDocument();
    expect(within(fiche).getByRole('columnheader', { name: 'À viser' })).toBeInTheDocument();
    expect(within(fiche).queryByText('Cette note est')).not.toBeInTheDocument();
    // Un autre palier se choisit d'un clic ; on revient au conseillé.
    const cases = within(fiche).getAllByRole('button', { pressed: false }).filter(b => /%/.test(b.textContent ?? ''));
    fireEvent.click(cases[cases.length - 1]);
    expect(within(fiche).getByRole('button', { name: 'Revenir au conseillé' })).toBeInTheDocument();
    fireEvent.click(within(fiche).getByRole('button', { name: 'Revenir au conseillé' }));
    expect(within(fiche).getByText('conseillé')).toBeInTheDocument();
  });

  it('les réglages (second tour) s\'enregistrent dans la session', async () => {
    render(<PrevisionsSession session={session} infos={infos} donnees={donnees} cursusLoading={false} />);
    fireEvent.click(screen.getByRole('button', { name: /Réglages/ }));
    const d = await screen.findByRole('dialog');
    fireEvent.change(within(d).getByLabelText('Second tour à partir de'), { target: { value: '9' } });
    fireEvent.click(within(d).getByRole('button', { name: 'Enregistrer' }));
    await waitFor(() => expect(modifierReglages).toHaveBeenCalledTimes(1));
    expect(modifierReglages.mock.calls[0][0].prevision).toMatchObject({ seuilAdmission: 10, seuilSecondTour: 9, poidsAnterieur: 0.25 });
  });
});
