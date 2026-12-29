import { Link } from "react-router-dom";
import type { ComponentType } from "react";
import { PACKS, type IconePack } from "@/lib/packs";
import { IconeExamenBlanc } from "./IconeExamenBlanc";

const ICONES: Record<IconePack, ComponentType<{ className?: string }>> = { "examen-blanc": IconeExamenBlanc };

const Packs = () => (
  <div className="p-4 md:p-6 space-y-6 pb-10">
    <div>
      <h1 className="text-2xl font-bold text-foreground">Packs</h1>
      <p className="text-sm text-muted-foreground">Les services que SenClass réalise pour votre école. Cliquez sur un pack pour le voir.</p>
    </div>

    <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5 gap-4">
      {PACKS.map((p) => {
        const Icone = ICONES[p.icone];
        return (
          <Link
            key={p.url}
            to={p.url}
            className="group aspect-square min-w-0 flex flex-col items-center justify-center gap-2 rounded-xl border border-border bg-card p-3 sm:p-5 text-center shadow-sm transition-all hover:border-primary hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Icone className="h-16 w-16 sm:h-24 sm:w-24 shrink-0 transition-transform group-hover:scale-105" />
            <span className="font-semibold text-foreground">{p.nom}</span>
            <span className="text-xs sm:text-sm text-muted-foreground">{p.resume}</span>
            <span className="text-xs sm:text-sm font-semibold text-primary">{p.prix}</span>
          </Link>
        );
      })}
    </div>
  </div>
);

export default Packs;
