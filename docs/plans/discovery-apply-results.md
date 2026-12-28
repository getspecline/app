# Discovery Review & Apply – přehrání pilotu

## Co test ověřil

Dají se původní rozhodnutí ze tří slepých sessions rozdělit podle původu, zkontrolovat a uložit bez ztráty obsahu a bez duplicit? Před přehráním jsme čekali počty produktových změn a starších mezer 0/2, 2/0 a 1/0. Test používá uložená rozhodnutí. Kvalitu samostatného rozhodování agenta znovu neměří.

| Scénář | Cesty | Úkoly | Produktové změny | Starší mezery | Nové revize | Změněné nebo nové bloky | Kontroly beze změny | MCP volání |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| A. Refaktor | 34 | 35 | 0 | 2 | 2 | 2 | 4 | 22 |
| B. Chybějící workflow | 15 | 22 | 2 | 0 | 2 | 4 | 12 | 22 |
| C. Zastaralé pravidlo | 4 | 6 | 1 | 0 | 1 | 1 | 3 | 17 |
| Celkem | 53 | 63 | 3 | 2 | 5 | 7 | 19 | 61 |

U refaktoru zůstává částečné pokrytí kvůli neověřenému původnímu časovému limitu. Výběr pro Apply záměrně zahrnul také obě starší mezery, aby prověřil uložení jejich návrhů. Ostatní běhy měly podle původního posouzení úplné pokrytí příslušného diffu.

## Metodika

1. Pro každý případ založit dočasný PostgreSQL, nahrát aktuální snapshoty demo Knowledge ze zdroje otevřeného pouze pro čtení a obnovit podmínky původního pilotu. A a C měly 259 dokumentů, B po odebrání jednoho dokumentu 258. U C se použil starší text jednoho pravidla.
2. Ze stejné historie získat přes GitButler původní base i target a porovnat otisk manifestu s archivem. V dočasné databázi nastavit syntetickou integrační větev. Původní feature větev musí být při požadavku na publikování odmítnuta.
3. Přes místní MCP handler spustit nový běh s publikačním záměrem, poslat manifest, spojit původní rozhodnutí s novými ID podle stabilních klíčů a obnovit návrhy. Porovnat všechny bloky s archivem. ID nových bloků přiřadí server v novém běhu, ID původních bloků se musí shodovat. Porovnat součty po dokončení i po načtení reportu.
4. V Review vybrat všechny návrhy a údržbu. Nejprve poslat nesprávný otisk Review. Po odmítnutí musí obsah, umístění a revize zůstat shodné se stavem před začátkem běhu. Poté aplikovat správný požadavek a zopakovat ho se stejným klíčem.
5. Ověřit shodu výstupu obou volání, neměnnost původních snapshotů, přesnou shodu nového obsahu včetně všech ID s odsouhlaseným návrhem a počet aplikovaných návrhů v závěrečném reportu. Porovnat kontrolní otisk původních dat, odstranit dočasnou databázi.

Všechny tři případy prošly. Celkový počet volání zahrnuje šest záměrně odmítnutých pokusů a tři opakované aplikace. Opakování nepřidalo žádnou revizi. Ani jeden diff nevycházel z uloženého synchronizačního bodu, takže se kontrolní bod neposunul. Původní data i archiv zůstaly beze změny.

## Omezení

Test běžel přes skutečný MCP handler s lokální testovací identitou. Neověřuje přihlášení nasazeného klienta ani příslušnost SHA ke vzdálené větvi. Správný integrační commit zde nahrazuje připravený vstup. Testovací kopie obsahovaly pouze aktuální snapshoty bez přenosu historických lidských ověření. Souběžné zápisy a chování při novém ověření vyžadují samostatné testy.

## Otázky mezi repozitáři

Při změně přístupového pravidla na serveru potřebujeme dodatečně ověřit, zda mobilní aplikace nabízí stejnou akci. Ve Frontyru byly podklady jen z jednoho repozitáře, proto tento scénář používá izolované testovací workspaces a repozitáře API, webu a mobilní aplikace. Původní Review odmítlo samostatný úkol bez návrhu dokumentu a údržby. V cílovém repozitáři ho pak nebylo možné dohledat.

Agent ve zdrojovém běhu uvede pozorování s relativní cestou, otázku a její `question.targetRepo`. K předání otázky zvolí tento úkol přes `followupTaskIds` v Review a Apply. Preview nic nepředává. Odkaz na původní úkol uchovává i případný blok, důvod a verzi zdrojového repozitáře. Cíl může být připojen později, jeho identita se porovnává přesně v témže workspace.

Otevřené otázky vrací `get_discovery_state` podle repo nebo runId i při prázdném diffu. Cílový agent prověří vlastní commit a připojí `closesFollowupId` ke svému doloženému rozhodnutí. Zvolí příslušný úkol v Review a Apply. Nejasný závěr, chybějící důkaz, cizí workspace ani jiný repozitář otázku neuzavřou. Server kontroluje vazby a deklarované cesty, nemá přístup ke zdrojovému kódu pro nezávislé ověření tvrzení.

V izolovaných testech nevznikla po opakování požadavku další otázka, při souběhu dvou odpovědí uspěla jedna a nejasná odpověď nechala otázku otevřenou. Reprodukce pomocí `pnpm --filter @specline/core exec vitest run src/discovery-followups.test.ts`.
