import { useState } from "react";
import { motion } from "framer-motion";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { lienWhatsApp } from "@/lib/contact";
import {
  borner, formaterFcfa, LIBELLE_UNITE, MATIERES_MAX, messageDevis, OPTIONS_PACK, OPTIONS_PAR_DEFAUT,
  prixOption, totalPack, type IdOption, type TailleExamen,
} from "@/lib/packExamenBlanc";

const CHAMPS: { cle: keyof TailleExamen; nom: string; max: number }[] = [
  { cle: "niveaux", nom: "Niveaux ou séries", max: 20 },
  { cle: "eleves", nom: "Élèves", max: 5000 },
  { cle: "matieres", nom: "Matières", max: MATIERES_MAX },
];

const PackExamenBlanc = () => {
  const [choix, setChoix] = useState<IdOption[]>(OPTIONS_PAR_DEFAUT);
  // Texte tel que tapé : on doit pouvoir vider un champ avant d'écrire un nouveau nombre.
  const [saisie, setSaisie] = useState({ niveaux: "1", eleves: "100", matieres: String(MATIERES_MAX) });

  const taille = Object.fromEntries(
    CHAMPS.map((c) => [c.cle, borner(parseInt(saisie[c.cle], 10), 1, c.max)]),
  ) as unknown as TailleExamen;
  const total = totalPack(choix, taille);

  const basculer = (id: IdOption) =>
    setChoix((avant) => (avant.includes(id) ? avant.filter((x) => x !== id) : [...avant, id]));

  return (
    <section id="packs" className="py-20 bg-muted/50 scroll-mt-16">
      <div className="container mx-auto px-4">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ duration: 0.5 }}
          className="text-center max-w-2xl mx-auto mb-12"
        >
          <h2 className="text-3xl md:text-4xl font-bold text-foreground mb-4">Pack Examen blanc</h2>
          <p className="text-muted-foreground">
            Préparez vos élèves au BFEM et au Bac. Cochez seulement ce dont votre école a besoin&nbsp;: vous ne payez rien d'autre.
          </p>
        </motion.div>

        <div className="max-w-5xl mx-auto grid gap-6 lg:grid-cols-[1fr_320px] items-start">
          <div className="bg-background rounded-2xl border border-border divide-y divide-border">
            {OPTIONS_PACK.map((o) => (
              <label
                key={o.id}
                htmlFor={`pack-${o.id}`}
                className="flex items-start gap-3 p-4 cursor-pointer hover:bg-muted/40 transition-colors first:rounded-t-2xl last:rounded-b-2xl"
              >
                <Checkbox
                  id={`pack-${o.id}`}
                  aria-label={o.nom}
                  checked={choix.includes(o.id)}
                  onCheckedChange={() => basculer(o.id)}
                  className="mt-0.5"
                />
                <span className="flex-1 min-w-0">
                  <span className="block font-semibold text-foreground">{o.nom}</span>
                  <span className="block text-sm text-muted-foreground">{o.detail}</span>
                </span>
                <span className="text-right shrink-0">
                  <span className="block font-semibold text-foreground whitespace-nowrap">{formaterFcfa(o.prix)}</span>
                  <span className="block text-xs text-muted-foreground">{LIBELLE_UNITE[o.unite]}</span>
                </span>
              </label>
            ))}
          </div>

          <div className="bg-background rounded-2xl border-2 border-primary p-6 lg:sticky lg:top-24">
            <h3 className="font-bold text-foreground mb-4">Votre estimation</h3>
            <div className="space-y-3 mb-5">
              {CHAMPS.map((c) => (
                <div key={c.cle} className="flex items-center justify-between gap-3">
                  <label htmlFor={`pack-${c.cle}`} className="text-sm text-muted-foreground">{c.nom}</label>
                  <Input
                    id={`pack-${c.cle}`}
                    type="number"
                    inputMode="numeric"
                    min={1}
                    max={c.max}
                    value={saisie[c.cle]}
                    onChange={(e) => setSaisie((s) => ({ ...s, [c.cle]: e.target.value }))}
                    onBlur={() => setSaisie((s) => ({ ...s, [c.cle]: String(taille[c.cle]) }))}
                    className="w-24 text-right"
                  />
                </div>
              ))}
            </div>

            <ul className="space-y-2 text-sm border-t border-border pt-4 mb-4">
              {OPTIONS_PACK.filter((o) => choix.includes(o.id)).map((o) => (
                <li key={o.id} className="flex justify-between gap-3">
                  <span className="text-muted-foreground">{o.nom}</span>
                  <span className="text-foreground whitespace-nowrap">{formaterFcfa(prixOption(o, taille))}</span>
                </li>
              ))}
              {choix.length === 0 && <li className="text-muted-foreground">Cochez au moins une option.</li>}
            </ul>

            <div aria-live="polite" className="border-t border-border pt-4 mb-5">
              <p className="text-sm text-muted-foreground">Total estimé</p>
              <p data-testid="pack-total" className="text-3xl font-bold text-foreground">{formaterFcfa(total)}</p>
              {total > 0 && (
                <p className="text-sm text-muted-foreground">
                  soit environ {formaterFcfa(Math.round(total / taille.eleves))} par élève
                </p>
              )}
            </div>

            {choix.length > 0 ? (
              <a
                href={lienWhatsApp(messageDevis(choix, taille))}
                target="_blank"
                rel="noopener noreferrer"
                className="block w-full py-3 rounded-lg text-sm font-semibold text-center bg-primary text-primary-foreground hover:bg-primary/90 transition-colors"
              >
                Demander un devis sur WhatsApp
              </a>
            ) : (
              <button type="button" disabled className="w-full py-3 rounded-lg text-sm font-semibold bg-muted text-muted-foreground cursor-not-allowed">
                Demander un devis sur WhatsApp
              </button>
            )}
            <p className="text-xs text-muted-foreground mt-3 text-center">Le prix final est confirmé dans le devis.</p>
          </div>
        </div>
      </div>
    </section>
  );
};

export default PackExamenBlanc;
