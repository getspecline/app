# Discovery mezi moduly

**Otázka.** Dokáže agent připojit doloženou závislost na jiném modulu a zachovat původní hranici zápisu?

## Měření před změnou

Z poslední zmrazené kopie 259 dokumentů Frontyru jsme mimo pět původně hodnocených modulů vybrali osm dvojic podle textu bloků a přímých citací. Výběr předcházel kontrole stromu, navigačních vazeb a shody cest. Jedna dvojice ležela uvnitř stejného modulu, a proto ji do měření přesahů nepočítáme. Sedm dvojic zbývalo v šesti zdrojových dokumentech. Zahrnovaly například potvrzení platby agenta pomocí přístupového klíče a omezení oprávnění schvalovatele podle účtu.

- Ve směru zdroj → cíl byly v relatedSlugs dvě ze sedmi dvojic. V libovolném směru jich bylo pět.
- Stejná cesta ve zdrojovém bloku a některém bloku cíle se objevila jednou ze sedmi případů.
- V dočasné PostgreSQL jsme načetli zmrazené revize se stabilními ID. Použili jsme zkušební integrační větev, prázdný diff a samostatné doložené úkoly pro vazby. Každý běh zahrnoval pouze modul zdroje. Uložení návrhů uspělo. Review odmítlo všech šest návrhů, protože vyžadovalo všechny cíle uvnitř stejného podstromu.

## Rozhodnutí a opakování

Při startu module discovery se vedle vybraného podstromu uloží identifikátory, revize a otisky metadat ostatních dokumentů workspace. Do inventáře, úkolů, citací a oprávnění k zápisu se externí položky nepřidají. Při kontrole návrhu se zobrazí pouze uvedené externí cíle. Review porovná jejich aktuální stav. Apply kontrolu zopakuje pod zámkem. Změna obsahu, umístění, odkazů nebo ověření vyžaduje novou kontrolu.

Na stejných vstupech prošlo všech šest návrhů. Všech sedm závislostí vedlo přes traceImpact zpět na očekávaný zdroj. Žádný běh neposunul kontrolní bod celého repozitáře. Testy pokrývají také cizí workspace, cíl přidaný po startu, pokus o úpravu mimo modul a ověření cíle po Review. Dočasná databáze byla odstraněna.

Jde o malý účelový vzorek. Měří validaci a průchod předem vybraných vazeb. Neurčuje přesnost automatického vyhledávání vztahů, nezávislou správnost důkazů ani podíl přesahů v celém produktu. Dvoustranné odkazy nebo shodné cesty mají sloužit jako vodítka. Agent musí vyhledat vlastníka i mimo strom a před zápisem potvrdit důkaz.

Reprodukce pravidel nad anonymními daty z kořene projektu:

```sh
pnpm --filter @specline/core exec vitest run src/discovery-cross-module.test.ts
```
