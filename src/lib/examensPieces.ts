// ═══════════════════════════════════════════════════════════════════════════
// PIÈCES À FOURNIR POUR UN EXAMEN — même logique que les pièces des dossiers
// des Financements : l'école écrit SA liste (rien n'est imposé), puis coche,
// pour chaque candidat, « Fournie » et « Conforme ».
//
//   • La liste vit dans les réglages de la session (exam_sessions.reglages).
//   • L'état d'un candidat vit sur sa ligne (exam_candidats.pieces).
//
// Une pièce retirée de la liste ne compte plus, mais l'état déjà coché reste
// enregistré : la remettre la retrouve telle quelle.
// ═══════════════════════════════════════════════════════════════════════════

export interface PieceExigee {
  id: string;
  nom: string;
  /** Facultative : demandée, mais ne rend pas le dossier incomplet. */
  obligatoire: boolean;
  /** Un fichier (scan, photo) est attendu en plus de la pièce papier. */
  fichierAttendu: boolean;
  /** Date limite de remise, AAAA-MM-JJ. */
  dateLimite?: string;
}

export interface PieceCandidat {
  pieceId: string;
  fournie: boolean;
  conforme: boolean;
  /** Chemin du fichier dans le bucket « examens ». */
  fichier?: string;
  commentaire?: string;
}

export type EtatPiece = 'manquante' | 'fournie' | 'conforme';
export type EtatDossierPieces = 'complet' | 'incomplet' | 'rien';

export const LIBELLE_ETAT_DOSSIER: Record<EtatDossierPieces, string> = {
  complet: 'Complet',
  incomplet: 'Incomplet',
  rien: 'Rien fourni',
};

/**
 * Pièces souvent demandées, proposées en un clic. Ce ne sont que des
 * suggestions : la liste de l'Office du Bac et celle du BFEM changent selon
 * l'année et l'académie, c'est l'école qui la fixe.
 */
export const SUGGESTIONS_PIECES = [
  'Extrait de naissance',
  "Photos d'identité",
  'Certificat de scolarité',
  'Droits d\'inscription',
  "Photocopie de la pièce d'identité",
];

export const nouvelIdPiece = (): string =>
  (globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`);

const texte = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');
const dateValide = (v: unknown): string | undefined => {
  const t = texte(v);
  return /^\d{4}-\d{2}-\d{2}$/.test(t) ? t : undefined;
};

/** La liste de la session, corrigée si elle est abîmée. */
export const lirePiecesExigees = (v: unknown): PieceExigee[] =>
  (Array.isArray(v) ? v : [])
    .map(p => (p && typeof p === 'object' ? p as Record<string, unknown> : {}))
    .filter(p => texte(p.id) && texte(p.nom))
    .map(p => ({
      id: texte(p.id),
      nom: texte(p.nom),
      obligatoire: p.obligatoire !== false,
      fichierAttendu: p.fichierAttendu === true,
      dateLimite: dateValide(p.dateLimite),
    }));

/** L'état d'un candidat, corrigé : une pièce conforme est forcément fournie. */
export const lirePiecesCandidat = (v: unknown): PieceCandidat[] =>
  (Array.isArray(v) ? v : [])
    .map(p => (p && typeof p === 'object' ? p as Record<string, unknown> : {}))
    .filter(p => texte(p.pieceId))
    .map(p => {
      const conforme = p.conforme === true;
      return {
        pieceId: texte(p.pieceId),
        fournie: p.fournie === true || conforme,
        conforme,
        fichier: texte(p.fichier) || undefined,
        commentaire: texte(p.commentaire) || undefined,
      };
    });

export const etatPiece = (pieces: PieceCandidat[], pieceId: string): EtatPiece => {
  const p = pieces.find(x => x.pieceId === pieceId);
  return p?.conforme ? 'conforme' : p?.fournie ? 'fournie' : 'manquante';
};

/** Un clic sur une case : manquante → fournie → conforme → manquante. */
export const etatSuivant = (e: EtatPiece): EtatPiece =>
  (e === 'manquante' ? 'fournie' : e === 'fournie' ? 'conforme' : 'manquante');

/**
 * Change une pièce d'un candidat ; rend une NOUVELLE liste. Décocher
 * « Fournie » retire « Conforme » ; cocher « Conforme » coche « Fournie ».
 */
export const changerPiece = (pieces: PieceCandidat[], pieceId: string, patch: Partial<Omit<PieceCandidat, 'pieceId'>>): PieceCandidat[] => {
  const avant = pieces.find(p => p.pieceId === pieceId) ?? { pieceId, fournie: false, conforme: false };
  const apres: PieceCandidat = { ...avant, ...patch, pieceId };
  if (patch.conforme === true) apres.fournie = true;
  if (patch.fournie === false) apres.conforme = false;
  if (!apres.commentaire?.trim()) delete apres.commentaire;
  if (!apres.fichier) delete apres.fichier;
  return [...pieces.filter(p => p.pieceId !== pieceId), apres];
};

/** Met une pièce dans un état donné (case cliquée, saisie en masse). */
export const mettreEtat = (pieces: PieceCandidat[], pieceId: string, e: EtatPiece): PieceCandidat[] =>
  changerPiece(pieces, pieceId, { fournie: e !== 'manquante', conforme: e === 'conforme' });

/**
 * Complet : toutes les pièces OBLIGATOIRES sont fournies ET conformes.
 * Rien fourni : aucune pièce de la liste n'a été remise.
 * Une pièce facultative ne rend jamais le dossier incomplet.
 */
export const etatDossierPieces = (exigees: PieceExigee[], pieces: PieceCandidat[]): EtatDossierPieces => {
  const etats = exigees.map(p => ({ p, e: etatPiece(pieces, p.id) }));
  if (exigees.length > 0 && etats.every(x => x.e === 'manquante')) return 'rien';
  return etats.every(x => !x.p.obligatoire || x.e === 'conforme') ? 'complet' : 'incomplet';
};

/** Une pièce est en retard si sa date limite est passée et qu'elle n'est pas remise. */
export const enRetard = (p: PieceExigee, e: EtatPiece, aujourdHui: string): boolean =>
  !!p.dateLimite && e === 'manquante' && p.dateLimite < aujourdHui;

/** Ce qui reste à faire, dans l'ordre de la liste (relances, fiche aux parents). */
export const manquesPieces = (exigees: PieceExigee[], pieces: PieceCandidat[]): { piece: PieceExigee; etat: EtatPiece }[] =>
  exigees
    .map(piece => ({ piece, etat: etatPiece(pieces, piece.id) }))
    .filter(({ piece, etat }) => etat === 'manquante' ? true : etat === 'fournie' && piece.obligatoire);

export const dateFr = (iso?: string): string =>
  iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '';
