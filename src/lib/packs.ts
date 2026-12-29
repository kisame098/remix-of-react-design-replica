import { formaterFcfa, OPTIONS_PACK } from '@/lib/packExamenBlanc';

// ════════════════════════════════════════════════════════════════════════════
// CATALOGUE DES PACKS — un bloc par pack dans la rubrique « Packs ».
// Ajouter un pack : une entrée ici, sa page de détail, et sa route dans App.tsx.
// ════════════════════════════════════════════════════════════════════════════

export type IconePack = 'examen-blanc';

export interface Pack {
  nom: string;
  resume: string;
  /** Repère de prix montré sur le bloc, tiré de la grille réelle du pack. */
  prix: string;
  url: string;
  icone: IconePack;
}

export const PACKS: Pack[] = [
  {
    nom: 'Examen blanc',
    resume: 'Préparez vos élèves au BFEM et au Bac',
    prix: `Sujets dès ${formaterFcfa(OPTIONS_PACK.find(o => o.id === 'sujets')!.prix)}`,
    url: '/packs/examen-blanc',
    icone: 'examen-blanc',
  },
];
