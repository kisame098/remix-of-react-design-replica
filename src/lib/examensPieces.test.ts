import { describe, it, expect } from 'vitest';
import {
  changerPiece, enRetard, etatDossierPieces, etatPiece, etatSuivant, lirePiecesCandidat, lirePiecesExigees,
  manquesPieces, mettreEtat, type PieceExigee,
} from './examensPieces';
import { lireReglagesSession } from './examens';

const extrait: PieceExigee = { id: 'e', nom: 'Extrait de naissance', obligatoire: true, fichierAttendu: true };
const photos: PieceExigee = { id: 'p', nom: "Photos d'identité", obligatoire: true, fichierAttendu: false, dateLimite: '2027-01-15' };
const lettre: PieceExigee = { id: 'l', nom: 'Lettre de motivation', obligatoire: false, fichierAttendu: false };
const liste = [extrait, photos, lettre];

describe('pièces à fournir — lecture', () => {
  it('une liste abîmée est corrigée : sans nom ou sans id, la pièce est ignorée ; obligatoire par défaut', () => {
    expect(lirePiecesExigees([{ id: 'a', nom: ' Photos ' }, { id: '', nom: 'x' }, { id: 'b' }, null, 'x', { id: 'c', nom: 'C', obligatoire: false, dateLimite: 'demain' }]))
      .toEqual([
        { id: 'a', nom: 'Photos', obligatoire: true, fichierAttendu: false, dateLimite: undefined },
        { id: 'c', nom: 'C', obligatoire: false, fichierAttendu: false, dateLimite: undefined },
      ]);
    expect(lirePiecesExigees(undefined)).toEqual([]);
  });

  it('une pièce marquée conforme est forcément fournie', () => {
    expect(lirePiecesCandidat([{ pieceId: 'e', conforme: true }])).toEqual([{ pieceId: 'e', fournie: true, conforme: true, fichier: undefined, commentaire: undefined }]);
  });

  it('les réglages d\'une session ancienne (sans pièces) se lisent : liste vide', () => {
    expect(lireReglagesSession({ examensBlancs: ['x'] })).toMatchObject({ examensBlancs: ['x'], pieces: [] });
  });
});

describe('pièces à fournir — suivi', () => {
  it('un clic fait tourner la case : manquante → fournie → conforme → manquante', () => {
    expect(etatSuivant('manquante')).toBe('fournie');
    expect(etatSuivant('fournie')).toBe('conforme');
    expect(etatSuivant('conforme')).toBe('manquante');
  });

  it('décocher « Fournie » retire « Conforme » ; cocher « Conforme » coche « Fournie »', () => {
    let p = changerPiece([], 'e', { conforme: true });
    expect(etatPiece(p, 'e')).toBe('conforme');
    p = changerPiece(p, 'e', { fournie: false });
    expect(p).toEqual([{ pieceId: 'e', fournie: false, conforme: false }]);
  });

  it('remettre une pièce à « manquante » garde le commentaire et le fichier', () => {
    let p = changerPiece([], 'e', { fournie: true, commentaire: 'illisible', fichier: 'a/b.pdf' });
    p = mettreEtat(p, 'e', 'manquante');
    expect(p[0]).toMatchObject({ fournie: false, commentaire: 'illisible', fichier: 'a/b.pdf' });
  });

  it('rien remis → « Rien fourni »', () => {
    expect(etatDossierPieces(liste, [])).toBe('rien');
  });

  it('toutes les obligatoires conformes → « Complet », même sans la pièce facultative', () => {
    const p = mettreEtat(mettreEtat([], 'e', 'conforme'), 'p', 'conforme');
    expect(etatDossierPieces(liste, p)).toBe('complet');
  });

  it('une obligatoire fournie mais pas encore vérifiée → « Incomplet »', () => {
    const p = mettreEtat(mettreEtat([], 'e', 'conforme'), 'p', 'fournie');
    expect(etatDossierPieces(liste, p)).toBe('incomplet');
  });

  it('une liste sans pièce obligatoire : rien à exiger, le dossier est complet dès qu\'une pièce est remise', () => {
    expect(etatDossierPieces([lettre], mettreEtat([], 'l', 'fournie'))).toBe('complet');
  });

  it('une pièce retirée de la liste ne compte plus', () => {
    const p = mettreEtat(mettreEtat([], 'e', 'conforme'), 'p', 'conforme');
    expect(etatDossierPieces([extrait], p)).toBe('complet');
  });

  it('manques : les pièces manquantes, et les obligatoires encore à vérifier', () => {
    const p = mettreEtat(mettreEtat([], 'e', 'fournie'), 'l', 'fournie');
    expect(manquesPieces(liste, p).map(m => `${m.piece.id}:${m.etat}`)).toEqual(['e:fournie', 'p:manquante']);
  });

  it('en retard : date limite passée et pièce non remise', () => {
    expect(enRetard(photos, 'manquante', '2027-01-16')).toBe(true);
    expect(enRetard(photos, 'manquante', '2027-01-15')).toBe(false);
    expect(enRetard(photos, 'fournie', '2027-02-01')).toBe(false);
    expect(enRetard(extrait, 'manquante', '2030-01-01')).toBe(false);
  });
});
