# Discovery Review & Apply

Stav po pilotu. Agent pracuje přes MCP. Preview je výchozí režim. Uživatel může přečíst návrh i později, vybrat dokumenty k aktualizaci a samostatně rozhodnout o doplnění starší dokumentace. Web ukazuje ověření, upozornění a zkontrolované zdroje. Výběr a publikování probíhá v chatu.

## Jak to vyzkoušet

Začněte v testovacím workspace na serveru po migracích 0023 až 0025 s aktualizovaným skillem specline-discover. Pro kontrolu bez zápisu do Knowledge stačí první zadání. Zbývající příklady používají pohromadě jeden testovací repozitář a jeho skutečnou integrační větev.

1. „Prověř rozdíly v posledním PR. Ukaž zvlášť nové chování, starší mezery, otevřené otázky a údržbu. Nic nepublikuj.“
2. „V tomto testovacím workspace zapni řízené publikování pro tento repozitář z větve main.“ Tím administrátor přepne **celý workspace** na povinný Review & Apply pro agenty. Pro další repozitáře musí větev nastavit samostatně. Ruční editace zůstávají dostupné.
3. „Na aktuálním integrovaném commitu připrav publikační běh s inventářem. Ukaž změny a původní ověření. Před Apply počkej.“ Vyberte jeden z navržených dokumentů.
4. „Publikuj pouze tento dokument. Ostatní návrhy nech uložené.“ Zkontrolujte jednu novou revizi. Při novém ověření nebo editaci mezi kroky 3 a 4 má nastat konflikt.
5. „Které workflow mohou přestat fungovat po změně této role? Ověř vlastníka pravidla a kombinuj graf s vyhledáváním.“ Zkontrolujte, které dopady agent doložil a kde se jen domnívá, že vazba existuje.

Stejné invarianty lze ověřit bez nastavení workspace. Testy vytvoří a odstraní vlastní lokální PostgreSQL databáze.

```sh
pnpm --filter @specline/core exec vitest run src/discovery.test.ts src/discovery-apply.test.ts src/discovery-followups.test.ts src/drift.test.ts src/knowledge-graph.test.ts src/impact.test.ts
pnpm --filter @specline/api exec vitest run src/server.test.ts
pnpm --filter @specline/web exec vitest run src/skill-download.test.ts
```

## Rozhodnutí a důvody

| Otázka | Rozhodnutí | Co ho podpořilo |
|---|---|---|
| Znamená každý návrh změnu produktu? | Původ určuje skupinu. Smíšený dokument se počítá jednou, včetně informace o obou původech. Nejasný původ jde k rozhodnutí. | U refaktoru tvořily oba návrhy starší mezery. |
| Stačí kontrolovat číslo revize? | Kontrolujeme i rodiče, odkazy, ověření a poslední kontroly zdrojů. | Nové ověření nebo přesun může proběhnout bez nové revize. Při souběhu dvou přemapování smí projít jen první. |
| Lze použít návrhy z PR po mergi? | Po integraci nový běh. Již připravený publikační návrh ze stejného integračního commitu lze znovu otevřít. | Squash nebo vyřešení konfliktů může změnit chování i SHA. |
| Kdy uložit starší mezeru? | Pouze při odpovídajícím zadání. Agent ji při úzké aktualizaci ponechá stranou. | Nadbytečné návrhy snižovaly čitelnost reportu. |
| Co se stane při konfliktu? | Jeden výběr je atomický. Nesouvisející návrhy lze znovu vybrat zvlášť. | Nevznikne dítě bez rodiče ani polovina vybraného zápisu. |
| Kam ukládat závislosti? | Do snapshotu vlastníka spolu s důvodem, ID cíle a otiskem podpůrného bloku. | Navigační vazby nezachycují směr ani důkaz. Ručně ověřený vzorek pokryly jen částečně. |
| Má graf nahradit vyhledávání? | Kombinovat obě metody, ověřit vlastníka a kontrolovat pokrytí. | Při stejném limitu pěti kandidátů pomohla kombinace i s neúplným grafem. |
| Co když další repozitář není dostupný? | Vytvořit samostatnou otázku pro cílový repozitář. Předání a uzavření vyžadují výběr v Apply. | Prázdný diff cílového repozitáře jinak skrýval dosud neprověřený dopad. |

## Kontrakt pro agenta

- `get_discovery_state` vrací policies, pro konkrétní repo i followups. `configure_discovery` přijímá repo, branch a expectedGeneration. Konfiguraci může změnit admin. Změna větve zneplatní dřívější publikační běhy a vynuluje checkpoint.
- `start_discovery` s purpose publish vyžaduje commit na nakonfigurované větvi. Pracovní strom zůstává pouze pro preview. Před sestavením návrhů platí [pravidla preview](discovery-preview-spec.md).
- `resolve_discovery` přijímá origin new, existing či unknown, pro missing je povinný. U update a lifecycle se staré záznamy bez origin považují za změnu produktu. behaviorChanged upřesňuje význam editace. Otázku pro jiný repozitář odliší question.targetRepo. Odpověď v cíli má closesFollowupId a místní podklady.
- `save_discovery_proposal` uchová celý návrh. relationships je úplný seznam, při vynechání zůstává původní včetně otisků. Pro samotné vazby doložte update na existujícím bloku. Změna životního cyklu při publikování vyžaduje doložený změněný blok. Stav removed dokument zachová.
- Po `finish_discovery` přečte agent report a konkrétní diffy. `review_discovery` přijímá runId, sha, proposalIds, volitelně includeMaintenance a followupTaskIds. Výsledek uvádí vybrané dokumenty, změněné a dříve ověřené bloky, původ, rozsah údržby a případný posun checkpointu.
- `apply_discovery` přijímá stejný výběr, reviewHash a requestId. Autor běhu znovu ověří commit lokálně. Server zkontroluje vstupy pod zámkem a publikuje rodiče před potomky. Stejný požadavek při ztrátě odpovědi vrátí původní výsledek. Změněný požadavek se stejným klíčem je konflikt. Zahození po publikování je zakázané. Při opravě vzniká další revize.
- Kontrolní bod se posune při úplném pokrytí repozitáře bez otevřených překážek a se všemi vybranými návrhy a kontrolami. Diff musí vycházet z uloženého checkpointu. První checkpoint vyžaduje inventář. Po dílčím publikování nebo více dávkách nad 100 návrhů je pro nový checkpoint potřeba další úplná kontrola.

## Hranice první verze

Server nemá checkout. Příslušnost SHA k větvi, aktuální tip, úplnost inventáře a význam tvrzení ověřuje agent. ReviewHash váže konkrétní výběr k běhu, nedokládá lidský souhlas. Přímý zápis agenta je blokovaný až po zapnutí řízeného režimu. Při běžné kontrole se nic nepublikuje. Platnost přesměrovaného zdroje vyžaduje shodu otisku bloku. Zastaralá vazba ani prázdný graf nejsou důkazem nulového dopadu.

## Měření

- [Výběr kandidátů z historie](discovery-candidate-results.md)
- [Přehrání Review & Apply a předání otázek](discovery-apply-results.md)
- [Ověření a upozornění na změny](drift-results.md)
- [Typované vztahy](graph-results.md)
- [Dopady při psaní specifikací](impact-results.md)
