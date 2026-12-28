# Discovery Apply a dříve ověřené chování

## Co ukázal test před implementací

V izolovaném PostgreSQL jsme ručně ověřili čtyři bloky a zapsali novou revizi. Stávající zápis zrušil ověření u změněného pravidla, přejmenovaného nadpisu i opravené cesty. Zachoval jen čtvrtý, nezměněný blok. Historické snapshoty zůstaly k dispozici, ale tabulka verifications už u prvních tří bloků neobsahovala původního ověřujícího. Počítat zánik ověření jako změnu chování by v tomto příkladu dalo tři upozornění na jednu změnu pravidla.

## Rozhodnutí

- Zápis Discovery Apply ve stejné transakci archivuje každé ukončené lidské ověření. Uloží ověřujícího, čas, revizi a otisk ověřeného bloku, novou revizi a odkazy na návrh a úkol s odůvodněním a podklady. Chybná vazba zastaví celou transakci. Opakování použije původní výsledek.
- Otevřené upozornění vyžaduje změnu obsahu bloku a závěr agenta o změně chování. U čistě textové opravy musí agent výslovně nastavit `behaviorChanged: false`. Když údaj chybí, u výsledků `update` a `lifecycle` předpokládáme změnu chování. Pouhá změna cesty nebo nadpisu upozornění neotevře. Významový úsudek agenta server samostatně neověří.
- Člověk v aktuální revizi uvidí původně ověřené tvrzení i zdroje, i když ověření pochází ze starší revize než bezprostřední předchůdce. Volba **Flag possible regression** zachová popis i upozornění. **Verify current behavior** ověří nový obsah a uzavře otevřená upozornění daného bloku. Agent ani kontrola shody s kódem je uzavřít nemohou.
- Vyhledávání vrací počty a nejvýše tři upozornění na dokument a tři kontroly vybraného bloku. Přes `read_context` lze načíst podrobnosti jednotlivých bloků. `trace_impact` přenáší otevřené upozornění k příslušnému dokumentu.
- Kontroly zdrojů jsou svázané s konkrétním repozitářem, cestou a otiskem bloku. V náhledu se nezobrazí jako aplikované. Po potvrzeném přesunu je vedle původní citace dostupná aktuální cesta, commit a datum kontroly. Bez pokrytí všech zdrojů se datum kontroly nepřenáší na celý dokument.

## Ověření po implementaci

Automatizované scénáře v `packages/core/src/drift.test.ts` používají dočasnou databázi, žádné reálné zápisy ve Frontyru. První test uchovává výchozí měření. Druhý používá skutečný Review a Apply nad změnou pravidla, opravou citace a upřesněním formulace. Ověření pocházela z revize 1, základ návrhu z revize 2 a výsledkem byla revize 3. Vznikly tři záznamy historie a jedno upozornění. Jedno aktivní ověření se zachovalo. Test pokrývá opakování, rollback, izolaci workspace, zamítnutí akce agenta i zastaralé revize, zobrazení ve vyhledávání a grafu, označení možné regrese a následné potvrzení.

Třetí test používá stejnou cestu ve dvou repozitářích. Po přesunu v jednom repozitáři se zobrazila jediná kontrola. Původní citace i ověření zůstaly beze změny. Po změně otisku bloku kontrola zmizela.

```sh
pnpm --filter @specline/core exec vitest run src/drift.test.ts src/context.test.ts src/discovery-apply.test.ts
pnpm --filter @specline/api exec vitest run src/server.test.ts
```

Jde o řízené scénáře pro ověření chování systému. Výsledky neměří přesnost rozhodování agentů na neznámých změnách. Historie zachycuje ukončená ověření při Discovery Apply od nasazení migrace 0023. Nepokrývá ruční odvolání ověření, starší přímé zápisy ani zpětnou rekonstrukci ztracených ověření.
