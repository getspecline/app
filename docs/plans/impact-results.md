# Impact Analysis · první měření

**Rozhodnutí.** Při změně pravidel nejdřív potvrdit vlastníka přes `read_context`. K běžnému hledání přidat `trace_impact` nad jeho stabilním ID. I po vrácení cesty hledat další možné závislosti. V šesti z deseti případů graf neměl žádnou vazbu pro daného vlastníka.

## Co jsme měřili

Před implementací jsme pro modul přístupů a pozvánek připravili deset anglických dotazů, sedm různých vlastníků a ke každému dotazu jeden očekávaný návazný blok s přímým důkazem. Úspěch znamenal nalezení tohoto konkrétního navazujícího dokumentu. Vyhledání samotného vlastníka nestačilo.

Lokální E5 v aktuálním workspace s 259 dokumenty vrátil správný návazný dokument na první pozici v 0 případech, v první trojici ve 3 a v první pětici ve 4. Přesný blok byl v první pětici třikrát. Stávající `relatedSlugs` v obou směrech pokrývaly čtyři dvojice. Samotné navigační odkazy nevyjadřují směr ani důvod dopadu.

Potom jsme v oddělené kopii použili sedm vazeb připravených druhým agentem nezávisle na klíči k dotazům. Oba agenti pracovali se stejnou Knowledge. Zápisy změnily pouze typované vazby. Výsledky E5 jsme po zápisu znovu změřili. Při kombinaci jsme vzali přímé vazby, doplnili chybějící místa podle E5 a odstranili duplicity podle ID.

| Postup | Nalezené návazné dokumenty z 10 |
|---|---:|
| E5, prvních pět dokumentů | 4 |
| Pouze přímé vazby potvrzeného vlastníka | 4 |
| Přímé vazby prvního výsledku E5 + E5, celkem pět | 6 |
| Přímé vazby potvrzeného vlastníka + E5, celkem pět | 7 |

E5 našel samotného vlastníka na prvním místě v pěti případech a v první pětici v devíti. Ve variantě s potvrzeným vlastníkem bylo jeho ID dodáno z klíče. Tento výsledek odhaduje přínos při správně zvoleném vstupu. Neověřuje schopnost agenta vlastníka samostatně vybrat. Přímý průchod bez rozšíření hledání v deseti lokálních měřeních trval 7,1 až 9,5 ms včetně přístupu k PostgreSQL. Součet deseti serializovaných odpovědí byl 13 268 bajtů před obálkou MCP.

## Co z výsledků neplyne

Jeden modul a deset navzájem závislých dotazů nestačí pro obecný odhad úspěšnosti. Klíč neobsahuje všechny přijatelné výsledky, takže nelze hodnotit přesnost ostatních kandidátů. Vztahy jsou ručně zadané. Měření nepokrývá jejich automatickou tvorbu, živý provoz ani historické změny kódu. Další test má odděleně ověřit správnost přiřazení vlastníka, chybějící vazby a chyby ve zdrojových blocích.

## Ověření implementace

`pnpm --filter @specline/core exec vitest run src/impact.test.ts src/context.test.ts` testuje skutečné PostgreSQL databáze včetně cizího workspace, skrytého rodiče, obnovení odstraněné funkce, změny důkazu, více cest, cyklu a limitů. Výsledek uvádí u každého kroku vlastníka, směr, revizi, důvod, blok a stav podpory. Návrat přes `read_context` zpřístupní celé podklady. Hloubka je nejvýše dvě, výstup obsahuje nejvýše 30 navazujících záznamů a čtyři cesty na záznam. Překročení limitu označí `truncated`. Podpora ve sporu, zastaralý důkaz, nepřímý důkaz a vazba k odstraněné funkci zůstanou viditelné pro kontrolu a nešíří se dál.

Samostatný lokální balíček `impact-01` obsahuje původní klíč, srovnávací skript a naměřené hodnoty. Data produktu a otázky zůstávají mimo repozitář.
