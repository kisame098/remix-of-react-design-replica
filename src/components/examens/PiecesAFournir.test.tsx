import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';

// ════════════════════════════════════════════════════════════════════════════
// Pièces à fournir : la liste se règle dans le module ; un clic sur une case
// fait tourner manquante → fournie → conforme ; le menu d'une colonne coche
// tous les élèves AFFICHÉS (filtre de classe) d'un coup.
// ════════════════════════════════════════════════════════════════════════════

const toast = vi.fn();
vi.mock('@/hooks/use-toast', () => ({ toast: (...a: unknown[]) => toast(...a) }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ school: { id: 'ecole', name: 'Lycée' } }) }));
vi.mock('@/components/documents/DocumentDialog', () => ({ DocumentDialog: () => null }));

import { PiecesAFournir } from './PiecesAFournir';
import type { SessionExamen } from '@/hooks/useExamensNationaux';
import type { DonneesSession, InfosCandidat } from './infosCandidat';
import type { PieceCandidat } from '@/lib/examensPieces';
import { REGLAGES_PREVISION_DEFAUT } from '@/lib/examensPrevision';

const session = (pieces: SessionExamen['reglages']['pieces']): SessionExamen => ({
  id: 's', type: 'bac', anneeScolaire: '2026-2027', nom: 'Bac 2027', verrouillee: false, createdAt: '',
  reglages: { examensBlancs: [], pieces, prevision: REGLAGES_PREVISION_DEFAUT },
});
const photos = { id: 'p', nom: "Photos d'identité", obligatoire: true, fichierAttendu: false };

const eleve = (id: string, nom: string, classId: string, pieces: PieceCandidat[] = []): InfosCandidat => ({
  candidat: { id, sessionId: 's', studentProfileId: `pr-${id}`, pieces },
  nom, prenoms: 'Awa', matricule: `M${id}`, classId, classe: classId === 'l2' ? 'Tle L2' : 'Tle S1', lignes: [],
});

const modifierPieces = vi.fn().mockResolvedValue(undefined);
const modifierReglages = vi.fn().mockResolvedValue(undefined);
const donnees = { modifierPieces, modifierReglages } as unknown as DonneesSession;

const afficher = (s: SessionExamen, eleves: InfosCandidat[]) =>
  render(<PiecesAFournir session={s} donnees={donnees} infos={new Map(eleves.map(e => [e.candidat.id, e]))} />);

beforeEach(() => { toast.mockClear(); modifierPieces.mockClear(); modifierReglages.mockClear(); });

describe('Pièces à fournir', () => {
  it('sans liste : on invite à l\'établir, et les suggestions s\'ajoutent en un clic', async () => {
    afficher(session([]), [eleve('a', 'DIOP', 'l2')]);
    fireEvent.click(screen.getByRole('button', { name: 'Établir la liste des pièces' }));
    const dialogue = await screen.findByRole('dialog');
    fireEvent.click(within(dialogue).getByRole('button', { name: /Extrait de naissance/ }));
    fireEvent.click(within(dialogue).getByRole('button', { name: 'Enregistrer' }));
    await waitFor(() => expect(modifierReglages).toHaveBeenCalledTimes(1));
    expect(modifierReglages.mock.calls[0][0].pieces).toMatchObject([{ nom: 'Extrait de naissance', obligatoire: true }]);
  });

  it('un clic sur une case manquante la passe à « fournie »', async () => {
    afficher(session([photos]), [eleve('a', 'DIOP', 'l2')]);
    fireEvent.click(screen.getByRole('button', { name: /Photos d'identité — DIOP Awa : manquante/ }));
    await waitFor(() => expect(modifierPieces).toHaveBeenCalledTimes(1));
    expect(modifierPieces.mock.calls[0][0]).toEqual([{ candidatId: 'a', pieces: [{ pieceId: 'p', fournie: true, conforme: false }] }]);
  });

  it('les compteurs : Complet, Incomplet, Rien fourni', () => {
    afficher(session([photos]), [
      eleve('a', 'DIOP', 'l2', [{ pieceId: 'p', fournie: true, conforme: true }]),
      eleve('b', 'FALL', 'l2', [{ pieceId: 'p', fournie: true, conforme: false }]),
      eleve('c', 'SOW', 's1'),
    ]);
    for (const [libelle, n] of [['Complet', '1'], ['Incomplet', '1'], ['Rien fourni', '1']]) {
      const carte = screen.getAllByRole('button').find(b => b.textContent?.startsWith(libelle) && b.textContent.endsWith(n));
      expect(carte, libelle).toBeTruthy();
    }
  });

  it('menu d\'une colonne : « conforme » pour tous les élèves affichés, sans réécrire ceux déjà conformes', async () => {
    afficher(session([photos]), [
      eleve('a', 'DIOP', 'l2', [{ pieceId: 'p', fournie: true, conforme: true }]),
      eleve('b', 'FALL', 'l2'),
      eleve('c', 'SOW', 'l2', [{ pieceId: 'p', fournie: true, conforme: false }]),
    ]);
    // L'en-tête de colonne est le seul bouton « Photos d'identité » qui ouvre un menu.
    const entete = screen.getAllByRole('button', { name: /^Photos d'identité/ }).find(b => b.getAttribute('aria-haspopup') === 'menu')!;
    fireEvent.pointerDown(entete, { button: 0, ctrlKey: false });
    fireEvent.click(await screen.findByRole('menuitem', { name: /Marquer « conforme »/ }));
    await waitFor(() => expect(modifierPieces).toHaveBeenCalledTimes(1));
    expect(modifierPieces.mock.calls[0][0].map((l: { candidatId: string }) => l.candidatId).sort()).toEqual(['b', 'c']);
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ title: "Photos d'identité : 2 élèves mis à jour." }));
  });
});
