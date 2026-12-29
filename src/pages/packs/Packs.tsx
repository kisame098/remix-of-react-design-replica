import { Link } from "react-router-dom";
import { FileCheck2 } from "lucide-react";
import { PACKS, type IconePack } from "@/lib/packs";

const ICONES: Record<IconePack, typeof FileCheck2> = { "examen-blanc": FileCheck2 };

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
            <span className="mb-1 flex h-12 w-12 sm:h-16 sm:w-16 items-center justify-center rounded-xl bg-primary/10 text-primary transition-colors group-hover:bg-primary group-hover:text-primary-foreground">
              <Icone className="h-6 w-6 sm:h-8 sm:w-8" />
            </span>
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
