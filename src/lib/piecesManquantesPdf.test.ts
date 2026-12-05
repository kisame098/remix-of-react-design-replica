import { describe, it, expect } from 'vitest';
import { genererRelancesPiecesPdf, type CandidatRelance } from './piecesManquantesPdf';
import type { PieceExigee } from './examensPieces';
import { logoDeTest } from '@/test/helpers/png';

// Les relances : la liste par classe et les fiches aux parents (deux par feuille).

const extrait: PieceExigee = { id: 'e', nom: 'Extrait de naissance', obligatoire: true, fichierAttendu: true, dateLimite: '2027-01-15' };
const photos: PieceExigee = { id: 'p', nom: "Photos d'identité", obligatoire: true, fichierAttendu: false };

const candidat = (nom: string, classe: string, manques: CandidatRelance['manques']): CandidatRelance =>
  ({ nom, prenoms: 'Awa', matricule: `M-${nom}`, classe, manques });

const brut = async (mode: 'liste' | 'fiches', candidats: CandidatRelance[]) => {
  const doc = await genererRelancesPiecesPdf({ ecole: { nom: 'Lycée Sainte Anne', logo: logoDeTest() }, session: { nom: 'Bac 2027' }, mode, candidats });
  return { doc, texte: Buffer.from(doc.output('arraybuffer')).toString('latin1') };
};

describe('relances des pièces PDF', () => {
  it('liste : une page par classe, chaque élève avec ses pièces ; une pièce remise non vérifiée est « à vérifier »', async () => {
    const { doc, texte } = await brut('liste', [
      candidat('DIOP', 'Tle L2', [{ piece: extrait, etat: 'manquante' }]),
      candidat('FALL', 'Tle S1', [{ piece: photos, etat: 'fournie' }]),
    ]);
    expect(doc.getNumberOfPages()).toBe(2);
    for (const t of ['PIÈCES MANQUANTES', 'TLE L2', 'DIOP', 'Extrait de naissance', 'vérifier', 'Bac 2027']) expect(texte, t).toContain(t);
  });

  it('fiches : deux par feuille, avec la date limite', async () => {
    const { doc, texte } = await brut('fiches', ['A', 'B', 'C'].map(n => candidat(n, 'Tle L2', [{ piece: extrait, etat: 'manquante' }])));
    expect(doc.getNumberOfPages()).toBe(2);
    expect(texte).toContain('RAPPEL AUX PARENTS');
    expect(texte).toContain('15/01/2027');
  });
});
