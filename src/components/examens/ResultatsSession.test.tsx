import { beforeAll, describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

// ════════════════════════════════════════════════════════════════════════════
// Résultats officiels : un choix s'enregistre tout de suite, avec la mention
// déduite et la prévision du moment ; une liste collée remplit d'un coup ;
// une session verrouillée est en lecture seule.
// ════════════════════════════════════════════════════════════════════════════

// Le menu déroulant (Radix) a besoin de ces fonctions, absentes de jsdom.
beforeAll(() => {
  if (!Element.prototype.hasPointerCapture) Element.prototype.hasPointerCapture = () => false;
  if (!Element.prototype.releasePointerCapture) Element.prototype.releasePointerCapture = () => {};
  if (!Element.prototype.scrollIntoView) Element.prototype.scrollIntoView = () => {};
});

vi.mock('@/hooks/use-toast', () => ({ toast: vi.fn() }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ school: { id: 'ecole' } }) }));
vi.mock('@/hooks/useExamensNationaux', () => ({ chargerResultatsPasses: vi.fn().mockResolvedValue([]) }));
vi.mock('./PrevisionsSession', () => ({
  usePrevisions: () => ({
    lignes: [{ info: { candidat: { id: 'a' } }, prevision: { suffisant: true, pAdmis: 0.62, brut: { moyenne: 10.8, ecart: 1.4 } } }],
    avancement: 1, calibration: null,
  }),
}));

import { ResultatsSession } from './ResultatsSession';
import { REGLAGES_PREVISION_DEFAUT } from '@/lib/examensPrevision';
import type { SessionExamen } from '@/hooks/useExamensNationaux';
import type { DonneesSession, InfosCandidat } from './infosCandidat';
import type { ResultatCandidat } from '@/lib/examensResultats';

const session = (verrouillee = false): SessionExamen => ({
  id: 's', type: 'bac', anneeScolaire: '2026-2027', nom: 'Bac 2027', verrouillee, createdAt: '',
  reglages: { examensBlancs: [], pieces: [], prevision: REGLAGES_PREVISION_DEFAUT },
});
const eleve = (id: string, nom: string, numeroTable: string, resultat?: ResultatCandidat): InfosCandidat => ({
  candidat: { id, sessionId: 's', studentProfileId: `p${id}`, numeroTable, pieces: [], resultat },
  nom, prenoms: 'Awa', matricule: '', classId: 'tle', classe: 'Tle S1', serie: 'S1', lignes: [],
});
const modifierResultats = vi.fn().mockResolvedValue(undefined);
const donnees = { modifierResultats, verrouiller: vi.fn() } as unknown as DonneesSession;
const afficher = (eleves: InfosCandidat[], verrou = false) =>
  render(<ResultatsSession session={session(verrou)} infos={new Map(eleves.map(e => [e.candidat.id, e]))} donnees={donnees} cursusLoading={false} />);

describe('Résultats officiels', () => {
  it('le taux se lit sur les présents', () => {
    afficher([eleve('a', 'DIOP', '1', { statut: 'admis_1' }), eleve('b', 'FALL', '2', { statut: 'ajourne' }), eleve('c', 'SOW', '3', { statut: 'absent' })]);
    expect(screen.getByText('1 admis sur 2 présents')).toBeInTheDocument();
  });

  it('un résultat choisi s\'enregistre avec la prévision du moment', async () => {
    modifierResultats.mockClear();
    const user = userEvent.setup();
    afficher([eleve('a', 'DIOP', '1')]);
    await user.click(screen.getByRole('combobox', { name: 'Résultat de DIOP Awa' }));
    await user.click(await screen.findByRole('option', { name: 'Admis au 1er tour' }));
    await waitFor(() => expect(modifierResultats).toHaveBeenCalledTimes(1));
    expect(modifierResultats.mock.calls[0][0]).toEqual([{ candidatId: 'a', resultat: { statut: 'admis_1', moyenne: undefined, mention: undefined, prevision: { pAdmis: 0.62, moyenne: 10.8, ecart: 1.4 } } }]);
  });

  it('une liste collée enregistre les candidats reconnus', async () => {
    modifierResultats.mockClear();
    afficher([eleve('a', 'DIOP', '12345'), eleve('b', 'FALL', '12346')]);
    fireEvent.click(screen.getByRole('button', { name: /Coller une liste/ }));
    const d = await screen.findByRole('dialog');
    fireEvent.change(within(d).getByLabelText('Liste collée'), { target: { value: '12345 Admis 14,20\n12346 Ajourné' } });
    fireEvent.click(within(d).getByRole('button', { name: /Enregistrer 2 résultats/ }));
    await waitFor(() => expect(modifierResultats).toHaveBeenCalledTimes(1));
    const [a, b] = modifierResultats.mock.calls[0][0];
    expect(a.resultat).toMatchObject({ statut: 'admis_1', moyenne: 14.2, mention: 'Bien' });
    expect(b.resultat).toMatchObject({ statut: 'ajourne' });
  });

  it('session verrouillée : lecture seule', () => {
    afficher([eleve('a', 'DIOP', '1')], true);
    expect(screen.getByRole('combobox', { name: 'Résultat de DIOP Awa' })).toBeDisabled();
    expect(screen.getByRole('button', { name: /Coller une liste/ })).toBeDisabled();
  });
});
