# Examens nationaux (Bac, BFEM) — cahier des charges

Module du **mode classique** uniquement (la formation professionnelle a déjà
son propre module Examens). Rédigé le 2026-12-05, à valider avant de coder.

Les valeurs marquées **⚠ proposition** ne viennent ni d'un client ni d'un
texte officiel : ce sont des valeurs par défaut que l'école peut modifier,
et qu'il faut confirmer.

---

## 1. Le constat de départ

- Modèle fourni : une page de **livret scolaire** par année (ici 2nde L,
  Groupe Scolaire La Recherche). Pour chaque discipline : note et rang à
  chaque semestre, appréciation et signature du professeur. En bas : moyenne
  et rang de chaque semestre, moyenne et rang annuels, avis du professeur
  principal, visa du chef d'établissement, avis du conseil d'orientation.
- Le dossier d'un candidat, c'est cette page **pour chaque année du cycle** :
  - Bac : 2nde, 1ère, Terminale ;
  - BFEM : 6ème, 5ème, 4ème, 3ème.
- **En production aujourd'hui (année 2026-2027) : 214 élèves en Terminale et
  32 en 3ème. Aucun n'a de notes des années passées dans SenClass.** Toutes
  les écoles ont commencé cette année. Conséquence : cette année, presque tout
  passe par la **saisie des années antérieures par l'école**. Elle doit donc
  être aussi rapide qu'une saisie de notes de classe, pas élève par élève.

## 1 bis. Ce que le module doit reprendre de Cursus et de Gestion des notes

Analyse du code existant (2026-12-05). Le module ne réinvente rien : il lit
ce que l'école a déjà réglé.

**Cursus (`Filieres.tsx`, `programmeCards.ts`)**
- Collège (6ème → 3ème) : une liste de matières par niveau
  (`niveau_default_subjects`). Lycée : des **séries** (`filieres`) avec leurs
  matières obligatoires, facultatives et leurs **créneaux de choix** (LV2,
  Sciences…). Chacune est définie « pour tous les niveaux », puis éventuellement
  redéfinie niveau par niveau (`mergeFiliere*` : la Philosophie seulement en
  Tle, un coefficient différent en 1ère…).
- La série d'une classe est fixée **pour une année**
  (`class_filiere_assignments`). Les classes, elles, sont réutilisées d'une
  année sur l'autre. La série d'un candidat se lit donc année par année.
  Exemple : « 2nde L » puis « 1ère L2 » puis « Tle L2 ».
- **Conséquence** : la saisie d'une année antérieure propose les matières du
  cursus **de ce niveau et de cette série**, et demande les choix de l'élève
  (quelle LV2…) pour cette année-là.

**Gestion des notes (`GradeManagement` → classe → matières → `SubjectGrades`)**
- Les **périodes** sont créées pour chaque année : semestres ou trimestres
  (le nombre est réglé par cycle dans Paramètres → Scolarité, `configScolarite`),
  et **examens internes** (type `exam`, une seule note par matière). Une
  période peut ne concerner que certaines classes.
- Les **matières sont recopiées pour chaque classe et chaque période** (table
  `subjects`), avec leur nom et leur coefficient. Elles ne sont reliées au
  cursus que par leur nom.
- Une note comprend jusqu'à **5 devoirs et une composition**. La moyenne
  d'une matière se calcule ainsi : moyenne des devoirs (tous, ou les 2 ou 3
  meilleurs, au choix **au moment d'imprimer le bulletin** : ce choix n'est
  enregistré nulle part), puis la moyenne avec la composition, puis le
  coefficient (`computeClassRanking`).
- **Profil académique de chaque élève** (`academicProfile.ts`) : matière
  activée ou non (choix, facultative, dispense), coefficient personnalisé.
  C'est lui qui dit quelles épreuves l'élève passe vraiment.
- Les **bulletins publiés** (`published_bulletins`) sont des **copies figées** :
  moyenne de chaque matière, rang général, classement de toute la classe (d'où
  le rang par matière), moyenne annuelle. C'est exactement ce que la famille a
  reçu.
- **Le chargement actuel ne lit que l'année en cours** (périodes, matières et
  notes filtrées sur l'année choisie). Lire les années passées d'un élève
  demande un chargement à part, par élève (`student_profile_id`) et sur toutes
  ses inscriptions.

**Ce que ça change dans ce cahier des charges**
1. Source « SenClass » d'une année passée = **les bulletins publiés de cette
   année** (chiffres officiels, déjà remis aux familles). À défaut de
   bulletin publié, on recalcule avec `computeClassRanking` sur toute la
   classe de l'époque, et l'année porte la mention « calculé, bulletin non
   publié ».
2. **Une même matière peut changer de nom d'une année à l'autre** (« LV1
   Anglais » / « Anglais », « Maths » / « Mathématiques »). Une table de
   correspondance est proposée automatiquement (noms rapprochés sans accents
   ni abréviations) et l'école peut la corriger. Sans elle, ni le
   récapitulatif « discipline × année » ni la prévision ne peuvent relier
   la 2nde à la Terminale.
3. La grille de saisie des années antérieures **ressemble à la saisie des
   notes** (`SubjectGrades` : un tableau élèves × colonnes avec des cases
   de note). Elle a autant de colonnes de semestre ou de trimestre que le
   règle le cycle.
4. Les **examens blancs** sont des examens internes existants. Dans la
   Configuration de la session, l'école coche les examens internes qui
   comptent comme « Bac blanc » ou « BFEM blanc ».
5. La prévision travaille sur **chaque devoir et chaque composition**, pas
   sur la moyenne du bulletin. Elle ne dépend donc pas du choix 2/3
   meilleurs devoirs, qui n'est pas enregistré.
6. Les épreuves d'un candidat viennent de son **profil académique** (LV2
   choisie, facultatives souscrites, dispense d'EPS) et de sa série de Tle.
7. L'appréciation par matière du livret est préremplie avec celle du bulletin
   (même barème), et reste modifiable.
8. Le nom de classe d'une année passée est le nom **actuel** de la classe
   (les classes sont réutilisées). Pour qu'un renommage ne réécrive pas un
   dossier déjà remis, le dossier se **fige** quand on l'imprime pour dépôt.
9. Le seuil de passage de chaque cycle (Paramètres → Scolarité) sert à
   préremplir la décision de fin d'année des années saisies.

## 2. Où se trouve le module

- Une rubrique **« Examens »** dans le menu du mode classique (icône examen).
  Nouvelle permission du personnel : **« Examens (Bac, BFEM) »**.
- Comme pour le mode guidé ou le site web : d'abord **ouverte aux écoles
  bêta-testeuses**, puis à toutes.
- Les réglages se font **dans le module** (rubrique « Configuration »),
  jamais dans Paramètres.

### Écran d'accueil : un bloc par session (modèle Promotions)

```
┌──────────────────────┐  ┌──────────────────────┐
│ Bac 2027             │  │ BFEM 2027            │
│ 214 candidats        │  │ 32 candidats         │
│ Dossiers 120/214     │  │ Dossiers 32/32       │
│ Pièces 80/214        │  │ Pièces 10/32         │
│ Réussite estimée 71 %│  │ Réussite estimée 84 %│
└──────────────────────┘  └──────────────────────┘
```

- **Créer une session** : type (Bac ou BFEM) et année. Les candidats sont
  proposés d'office : tous les élèves des classes de niveau `Tle` (Bac) ou
  `3ème` (BFEM) de l'année. L'école peut en retirer ou en ajouter.
- **Dupliquer** une session reprend ses réglages (pièces, examens blancs,
  seuils) pour l'année suivante.

### L'espace d'une session : colonne de rubriques à gauche (modèle Gestion des paiements)

| Rubrique | Contenu |
|---|---|
| Vue d'ensemble | Chiffres clés, élèves à risque, matières à risque, dossiers incomplets |
| Candidats | Liste avec filtres (classe, série, état du dossier, risque), vue Grille ou Tableau |
| Dossiers scolaires | Les notes des années du cycle : remplissage, contrôle, impression |
| Pièces à fournir | Liste des pièces, suivi par élève, relances |
| Prévisions | Taux de réussite par élève et par classe, matières à renforcer |
| Résultats | Résultats officiels après l'examen, statistiques |
| Configuration | Pièces exigées, examens blancs, seuils, poids des années |

Actions sur une ligne d'élève : des icônes, chacune ouvre **une fenêtre sur
un seul sujet** (son dossier scolaire, ses pièces, sa prévision).

---

## 3. Dossier scolaire (le livret du cycle)

**Décision (2026-12-05) : le dossier s'arrête à l'année d'avant l'examen**
(2nde et 1ère pour le Bac ; 6ème, 5ème, 4ème pour le BFEM). Il se dépose
avant même le premier semestre de la Tle ou de la 3ème : cette année ne
figure ni à l'écran, ni sur le PDF, ni dans le calcul « dossier complet ».
Ses notes servent seulement aux prévisions.

### 3.1 D'où viennent les notes d'une année

Chaque année du cycle d'un candidat a **une source**, affichée sur une pastille :

| Source | Quand | Ce qui se passe |
|---|---|---|
| **SenClass** | L'élève était inscrit dans l'école cette année-là et des notes existent | Moyennes et rangs calculés par le moteur des bulletins (`useClassRanking`, `cumulativeAverage`). Rien à saisir. |
| **Saisie de l'école** | Élève arrivé en cours de cycle, ou école qui vient de commencer SenClass | L'école saisit les notes du livret (voir 3.2) |
| **Document déposé** | L'école a seulement le livret papier ou un bulletin d'une autre école | Photo ou PDF joint à l'année. On peut le garder comme seule pièce, ou s'en servir pour saisir les notes en le voyant à côté. |

- Une année « SenClass » peut être **corrigée à la main** (matière manquante,
  rang officiel différent). La correction est signalée et réversible : on
  peut revenir aux notes de SenClass.
- Une année d'une autre école garde le **nom de l'établissement d'origine**,
  la classe et l'effectif. Ils sont imprimés sur sa page.
- L'historique est rattaché à l'**élève** (`student_profiles`), pas à la
  session. Le dossier BFEM d'un élève de 3ème sert donc encore s'il reste à
  l'école jusqu'au Bac, et une année saisie une fois ne se ressaisit jamais.

### 3.2 Saisie rapide des années antérieures

C'est le point le plus important pour la première année d'utilisation.

- **Par classe, comme la saisie des notes** : on choisit la classe
  candidate, l'année (par exemple 1ère) et le semestre. On obtient un tableau
  élèves × disciplines, et on passe d'une case à l'autre avec Tab ou Entrée.
- **Les disciplines sont proposées d'après le cursus de la série** (Cursus →
  filière de la classe, niveau concerné). L'école peut en ajouter ou en retirer.
- **Les rangs** se calculent seuls sur les notes saisies quand toute la classe
  était dans l'école. Ils restent **modifiables**, car un élève venu d'ailleurs
  a son rang officiel, dans sa classe d'origine.
- **Les moyennes semestrielles et annuelles** se calculent avec les
  coefficients du cursus. On peut aussi les saisir directement quand l'école
  ne dispose que du récapitulatif.
- **Saisie minimale acceptée** : si l'école n'a que la moyenne annuelle d'une
  année, ça suffit pour la prévision. Le livret imprimé montre alors
  seulement ce qui est connu, sans cases vides gênantes.
- **Import Excel/CSV** : un modèle de tableau à télécharger, puis à remplir
  et renvoyer. Les règles d'import sont les mêmes que pour les élèves : une
  valeur ambiguë est refusée, jamais devinée.
- Les appréciations, le nom des professeurs et l'avis du professeur principal
  sont **facultatifs**.

### 3.3 Le document imprimé (« Dossier scolaire »)

Il est dans le style des documents SenClass (comme les bulletins et les
reçus) : en-tête de l'école avec son logo et ses coordonnées, PDF vectoriel
A4, et non une copie du modèle papier.

1. **Page de garde et récapitulatif du cycle** : identité du candidat
   (photo, matricule, date et lieu de naissance, série), puis un tableau
   « discipline × année » avec la moyenne annuelle de chaque discipline sur
   chaque année, la moyenne générale et le rang de chaque année, et la
   décision de fin d'année.
2. **Une page par année** : le contenu du livret (discipline, note et rang
   par semestre, appréciation, professeur), les moyennes et rangs, l'avis du
   professeur principal, le visa du chef d'établissement, l'avis du conseil
   (admis en classe supérieure / redouble / exclusion). Une année d'une autre
   école porte son établissement d'origine.
3. **Option « joindre les documents déposés »** : les photos et PDF des
   années déposées sont ajoutés en fin de dossier.

- Impression **à l'unité ou par classe** (un seul PDF pour toute la classe),
  avec la règle de recto verso habituelle.
- **Contrôle avant impression** : une liste « dossiers incomplets » indique
  quelle année manque à quel élève.

---

## 4. Pièces à fournir et suivi

- **Configuration** : la liste des pièces de la session. Pour chaque pièce :
  un nom, « obligatoire » ou « facultative », « un fichier est-il attendu »,
  et une date limite facultative. **⚠ proposition** : une liste de départ
  modifiable (extrait de naissance, photos d'identité, certificat de
  scolarité, droits d'inscription à l'examen…), à confirmer avec une école ;
  rien n'est imposé.
- **Suivi** (même logique que les dossiers des Financements, déjà en
  production) : pour chaque élève et chaque pièce, on note **Fournie**,
  **Conforme**, éventuellement un fichier et un commentaire. Des
  pastilles **Complet / Incomplet / Rien fourni**, des filtres et des
  compteurs sont affichés.
- **Coché en masse** : « tous les élèves de TL2 ont rendu leurs photos » en
  un clic.
- **Relances** :
  - liste imprimable « Pièces manquantes » par classe ;
  - fiche par élève à remettre aux parents ;
  - message aux familles par les notifications du portail (déjà en place).
- **Plus tard** : sur le portail, l'élève et ses parents voient ce qui
  manque encore.

---

## 5. Prévisions : taux de réussite estimé

### 5.1 Ce que l'on estime

Pour chaque candidat :
- la **probabilité d'être admis** (au premier tour, puis à l'issue du second
  tour pour le Bac) ;
- un **intervalle**, c'est-à-dire la marge d'erreur de l'estimation ;
- la **moyenne d'examen attendue** et la **mention probable** (seuils déjà
  dans `bacMention.ts`).

Pour la classe et pour la session : le **taux de réussite attendu** (la
somme des probabilités, pas le nombre d'élèves au-dessus de 50 %), avec sa
fourchette.

### 5.2 Le modèle

**Décision (2026-12-05) : les coefficients de l'examen sont ceux du bulletin**
(cursus de la série, profil de l'élève). L'écart avec la grille officielle
est jugé trop faible pour fausser le calcul. Il n'y a donc pas de grille
d'examen à saisir.

Le modèle s'appelle un **modèle bayésien hiérarchique avec simulation de
Monte-Carlo**. Il travaille en quatre couches.

**Couche 1 : le vrai niveau de l'élève dans chaque matière (θ).**
Chaque note est vue comme une *mesure imparfaite* d'un niveau caché :

    note = θ(élève, matière) + pente × date + bruit

- **Le bruit dépend du type de note.** Un devoir est plus bruité qu'une
  composition, et une composition plus qu'un examen blanc. La taille du
  bruit n'est **pas choisie à la main** : elle est **mesurée dans les notes de
  l'école** (la dispersion des notes d'un même élève dans une même matière,
  calculée sur toute l'école).
- **Point de départ (« a priori »).** Avant de regarder les notes de l'élève,
  on part de la moyenne de sa classe dans la matière. C'est ce qu'on appelle
  la **contraction** (*shrinkage*) :
  - avec 2 notes, l'estimation reste proche de la moyenne de la classe et
    l'incertitude est large ;
  - avec 10 notes, ce sont les notes de l'élève qui décident.
  Un élève n'est donc jamais classé « en danger » sur une seule mauvaise note.
- **Années précédentes (2nde, 1ère ou 6ème → 4ème), seulement si elles sont
  fournies.** Elles affinent ce point de départ, avec une incertitude
  volontairement **gonflée** : c'est ainsi qu'elles pèsent peu.
  **⚠ proposition**, réglable : l'année d'examen pèse environ 75 %, les années
  d'avant 25 %, la plus récente comptant davantage. Une année absente est
  simplement ignorée, jamais comptée zéro.
- **Tendance.** La pente est estimée sur l'année d'examen. Elle est ramenée
  vers zéro tant qu'il y a peu de notes, pour qu'une seule bonne note ne
  fasse pas croire à une remontée.

Cette couche donne, pour chaque matière, un **niveau estimé avec sa marge
d'erreur**. Le calcul est exact (formules « normale-normale »), sans
approximation.

**Couche 2 : le jour de l'examen.**

    note d'épreuve = θ + écart école/examen + forme du jour + aléa de l'épreuve

- **Forme du jour** : un tirage **commun à toutes les épreuves** d'un même
  élève. C'est ce qui lie les matières entre elles : un mauvais jour touche
  plusieurs épreuves. Sans ce lien, le modèle serait trop optimiste.
  L'ampleur de ce lien est estimée sur l'école, à partir de la corrélation
  entre les compositions d'un même élève.
- **Écart école/examen** : zéro au départ (affiché comme tel). Il est appris
  plus tard (couche 4).

**Couche 3 : simulation (Monte-Carlo).**
- Pour chaque élève, **10 000 examens simulés**. Chaque fois, on tire un niveau
  par matière dans sa marge d'erreur, une forme du jour et un aléa par
  épreuve. On calcule ensuite la moyenne avec les coefficients du bulletin et
  on regarde si elle dépasse le seuil.
- Probabilité d'admission = part des simulations au-dessus du seuil. Le
  second tour, la mention probable et la fourchette se lisent de la même façon.
- Les nombres aléatoires suivent une **suite fixée par élève** : le même calcul
  redonne toujours le même résultat (testable, et pas de pourcentage qui
  bouge à chaque ouverture de l'écran).
- **Matières à renforcer** : on relance la simulation avec +2 points dans une
  matière, sur **les mêmes tirages**. L'écart mesuré est alors dû seulement à
  la matière, pas au hasard.
- Ordre de grandeur : 214 candidats × 10 000 tirages × environ 10 matières =
  20 millions d'opérations, quelques secondes dans le navigateur, en tâche de
  fond.

**Couche 4 : apprendre des résultats officiels (calibration).**
- Il n'y a **aucun résultat de Bac dans SenClass aujourd'hui**. Un modèle
  « appris » (régression logistique, apprentissage automatique) n'aurait
  donc rien sur quoi apprendre. C'est pour ça que le modèle part des notes
  et fonctionne dès la première année.
- Quand l'école saisit ses résultats, on **ajuste l'écart école/examen et la
  forme du jour** pour que les probabilités annoncées correspondent à la
  réalité observée. Par exemple : sur les élèves annoncés à 70 %, environ
  70 % doivent avoir réussi.
- La **qualité de la prévision** est mesurée et montrée à l'école (score de
  Brier : écart moyen entre la probabilité annoncée et le résultat réel).
  La prévision doit faire mieux que la règle naïve « moyenne ≥ 10 =
  admis ».

**Seuils d'admission.** **⚠ à confirmer** : le seuil et la règle du second
tour du Bac sénégalais, et ceux du BFEM. Ils sont réglables et ne sont pas
codés en dur.

**Garde-fous d'affichage :**
- **« Pas assez de notes »** au lieu d'un pourcentage quand l'année d'examen a
  trop peu de notes. **⚠ proposition** : moins de 2 notes dans plus de la
  moitié des disciplines.
- À côté de chaque pourcentage : **« sur quoi repose l'estimation »** (nombre
  de notes, années fournies, examen blanc ou non).
- C'est une **aide au suivi pédagogique**, jamais une décision :
  - rien n'est montré à l'élève ni aux parents par défaut ;
  - le libellé reste prudent (« estimation ») ;
  - le calcul est fait par des fonctions pures et testées, comme le reste
    du chemin des notes.

**Ajouts de décembre 2026 (à la demande du directeur)**

- *Échelle de l'examen.* Les devoirs (on s'y rattrape) sont en moyenne plus hauts que les compositions, et les compositions plus hautes que les examens blancs. Ces écarts sont mesurés dans l'école (au moins 20 paires élève-matière) et retirés avant tout calcul : le niveau estimé est celui d'un examen blanc s'il y en a, sinon celui d'une composition.
- *Régularité.* Chaque élève a sa propre dispersion (écarts entre ses notes, rapportés à ceux de l'école), ramenée vers celle de l'école d'autant plus qu'il a peu de notes (bayésien empirique, loi inverse-khi²). Elle élargit son incertitude et l'aléa de son jour d'examen : à même moyenne, un élève irrégulier au-dessus du seuil a moins de chances, en dessous il en a plus.
- *Repère national.* Taux de réussite définitifs du Bac (2015-2026) et du BFEM (2016-2026), et du Bac par série (2024, 2025), sources dans `src/lib/examensReperesNationaux.ts`. Le repère d'une série = niveau national des trois dernières sessions + écart propre de la série (échelle logit). Le taux prévu d'une série est tiré vers ce repère pour une part réglable (50 % par défaut, choix de départ et non un chiffre publié), divisée par 1 + le nombre de sessions dont l'école a saisi les résultats.
- *Dominantes.* Déjà comptées : chaque matière pèse son coefficient dans la moyenne simulée.

### 5.3 Signaler les élèves en difficulté

- Trois niveaux : **En danger**, **À surveiller**, **En bonne voie**.
  **⚠ proposition** : en dessous de 40 %, de 40 à 70 %, au-dessus de 70 %.
  Réglable.
- La liste est triée par risque, avec le changement depuis la dernière
  période : « a baissé de 12 points depuis le semestre 1 ».

### 5.4 Les matières à renforcer, pour chaque élève

Il ne s'agit pas de simplement « ses plus mauvaises notes ». Le module classe
les disciplines selon **ce qu'un progrès rapporterait vraiment à l'élève** :
- son gain de chances d'être admis s'il prend 2 points dans cette discipline
  (le coefficient de la matière compte) ;
- avec le détail : « Philosophie (coef. 5) : 7,8 de moyenne, +2 points font
  passer ses chances de 38 % à 55 % ».

Une discipline faible mais à petit coefficient passe donc après une
discipline moyenne à gros coefficient.

**Remplacé en décembre 2026 : objectif conseillé et chemin.** La fiche ne dit plus « +2 points dans telle matière » (qui favorisait toujours les gros coefficients, même là où l'élève est déjà bon). Pour chaque palier (second tour si réglé, admis, Assez Bien, Bien, Très Bien) :

- le *plafond* de chaque matière = la note que l'élève atteint au moins une fois sur six d'après ses notes de l'année (et les années passées ramenées au niveau de la Terminale : écart 2nde/1ère → Terminale mesuré dans l'école) ; réglable (« 1 fois sur N ») ;
- le *chemin* = espérance conditionnelle des niveaux sachant que la moyenne pondérée atteint le palier : écart de la matière ∝ coefficient × variance propre de l'élève dans la matière, sans dépasser les plafonds (remplissage par paliers) ;
- on *vise* le plus haut palier dont le chemin tient sous les plafonds ; aucun : compromis (premier palier, chemin au maximum réaliste, moyenne maximale affichée).

### 5.5 Les matières qui mettent la classe en danger

Pour chaque classe et chaque discipline :
- la part des élèves sous la moyenne ;
- la moyenne de la classe et sa tendance ;
- l'**impact** : combien d'élèves passeraient au-dessus du seuil si la classe
  gagnait 2 points dans cette discipline.

Une discipline est **signalée** quand beaucoup d'élèves sont faibles et que
son coefficient est élevé. **⚠ proposition** : plus de 40 % des
élèves sous 10. Réglable. Exemple de message : « Mathématiques en TS2 :
62 % des élèves sous 10, coef. 5. Renforcer cette matière ferait passer
6 élèves au-dessus du seuil. »

Ces signaux se retrouvent aussi dans la Vue d'ensemble de la session.

---

## 6. Résultats officiels

- Après l'examen, l'école saisit pour chaque candidat : admis au premier
  tour, admis au second tour, ajourné, absent, ainsi que la mention et la
  moyenne obtenue si elle la connaît. Elle peut aussi importer une liste.
- Ce qu'on en tire :
  - le taux de réussite de l'école par série et par classe ;
  - la comparaison avec la prévision ;
  - l'évolution d'une année à l'autre.
- Ces résultats servent ensuite à corriger les prévisions suivantes (§5.2,
  étape 4).
- Une session dont les résultats sont saisis peut être **verrouillée**.

---

## 7. Données (SQL dans `docs/sql/examens_nationaux.sql`)

| Table | Contenu |
|---|---|
| `exam_sessions` | école, type (bac/bfem), année, réglages en jsonb (examens blancs ; pièces et poids aux étapes suivantes), verrouillée |
| `exam_candidats` | session, élève (`student_profile_id`), inscription de l'année, n° de table et centre (facultatifs), dossier figé (jsonb, qui et quand) |
| `cursus_annees` | élève, année scolaire, niveau, établissement d'origine, classe, série, effectif, nombre de périodes, **disciplines en jsonb** (coef., note et rang par période, appréciation), moyennes et rangs des périodes en jsonb, moyenne et rang annuels, avis, décision, document déposé, « année SenClass corrigée » |

Choix faits pendant l'étape 1 :

- **Pas de table `cursus_notes`** : une année se lit et s'écrit toujours d'un
  bloc (saisie, dossier, impression) ; les notes vont dans `cursus_annees.matieres`.
- **Pas de table `exam_correspondances`** : les noms de matières équivalents
  (« Maths » = « Mathématiques ») sont reconnus par une liste intégrée, et
  l'école peut en ajouter dans ses paramètres (`settings.correspondancesMatieres`).
- **Pas de table `exam_pieces`** (étape 2) : comme les dossiers des
  Financements, la liste des pièces est dans `exam_sessions.reglages.pieces`
  et l'état de chaque candidat dans `exam_candidats.pieces` (jsonb,
  `docs/sql/examens_pieces.sql`). Les fichiers vont dans le bucket « examens ».
- Les relances aux familles par notification passent à l'étape 4, avec la
  vue du portail : la notification doit mener à une page qui montre ce qui
  manque.
- Les années SenClass ne sont **pas** recopiées : elles sont lues à chaque
  ouverture (bulletins publiés, sinon recalcul). Seules les années saisies,
  corrigées ou déposées ont une ligne dans `cursus_annees`. Le dossier figé au
  moment du dépôt en garde une copie dans `exam_candidats.dossier_fige`.

Règles de sécurité (RLS) : tout est limité à l'école et à la permission
« Examens ». Les fichiers vont dans un espace de stockage privé, comme pour
les Financements. Rien n'est jamais supprimé en cascade depuis les notes de
classe.

---

## 8. Découpage proposé (une PR par étape, chacune utilisable seule)

1. **Socle et dossier scolaire** : rubrique, sessions, candidats, chargement
   des années passées d'un élève (bulletins publiés, sinon recalcul),
   correspondance des noms de matières, saisie rapide par classe d'après le
   cursus, import, document déposé, PDF du dossier, dossier figé à
   l'impression.
2. **Pièces à fournir** : configuration, suivi, saisie en masse, relances.
3. **Prévisions** : modèle, élèves en difficulté, matières à renforcer,
   matières à risque, Vue d'ensemble.
4. **Résultats et apprentissage** : résultats officiels, statistiques,
   correction des prévisions, et ce que voit le portail (pièces manquantes).

## 9. À confirmer avant ou pendant le développement

- Règles d'admission et de second tour du Bac sénégalais, et du BFEM.
- Liste habituelle des pièces demandées par l'Office du Bac et pour le BFEM.
- Le livret doit-il garder toutes les rubriques du modèle papier (appréciation
  et signature par discipline, avis du conseil d'orientation), ou la page de
  récapitulatif suffit-elle pour certains usages ?
