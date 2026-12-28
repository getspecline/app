# Jak vést review specifikace

[Znalostní báze](README.md) · [Šablona výstupu](templates.md) · [Ukázka review](permissioning-review.md)

**Výstupem je rozhodnutí pro konkrétní rozsah.** Dokument může být připravený na produktovou diskusi, i když ještě nelze spustit migraci. Na začátku pojmenuj kontrolovanou revizi a rozhodnutí, ke kterému review slouží.

## 1. Ověř záměr a zdroje

- [ ] Pojmenuj potřebu, dotčené osoby, cílový výsledek a hranice změny vlastními slovy.
- [ ] Porovnej zadání, schválenou verzi, otevřená rozhodnutí a změny od poslední kontroly. Zaznamenej nedostupný podklad a jak omezuje závěr.
- [ ] Urči dotčené oblasti podle [T1 až T8](technical.md). U malé změny stačí dotčené chování a jeho bezprostřední okolí.
- [ ] Rozliš potvrzenou skutečnost, návrh a předpoklad. Návrh v diagramu nebo maketě není automaticky schválené pravidlo.

## 2. Zkus dokument použít

- [ ] Projdi jen obsah a první věty. Najdeš změnu, zákaz, důsledky a překážky bez znalosti příkladu?
- [ ] Otevři kapitolu přímo uprostřed. Dokážeš určit, které role a stavy se pravidla týkají? Používají text, tabulka a obrázek stejné pojmy?
- [ ] Zavři doplňující detaily. Ověř, že nezmizelo kritérium přijetí ani překážka nasazení.
- [ ] Porovnej otevřené otázky s rozhodnutími. Je zřejmé, co je dohodnuté, co je pouze doporučení a co se odkládá? Ověř i počty, ID a odkazy na dopad.
- [ ] U změn schématu srovnej diagram s migrací. U podmínek projdi zamítavou větev až do konečného stavu. U snímků porovnej výřez s celou obrazovkou.
- [ ] Vykreslený dokument zkontroluj podle [V1 až V6](visual.md). Zvlášť zaznamenej kontrolu zdroje a kontrolu čtečky. Z Markdownu samotného nelze odvodit skutečný kontrast či chování klávesnice.

## 3. Zkus vyvrátit požadavky

Nejdřív posuď jednotlivé výroky podle [P3 až P6](writing.md). Pak prověř celou sadu včetně technického návrhu. Pro každé rizikové pravidlo změň jednu vstupní podmínku a předpověz výsledek před čtením implementace.

| Změň právě jednu věc | Co má review odhalit |
| --- | --- |
| Povolený účet A nahraď účtem B | Zda se oprávnění kontroluje proti správnému objektu |
| Druhé přiřazení uděluje stejnou akci | Zda odebrání prvního skutečně ruší celý přístup |
| Před uložením změň stav na serveru | Zda je definované pořadí a chování při souběhu |
| Během převodu dojde k chybě | Co je již zapsáno a zda lze bezpečně pokračovat |
| Přidej existující záznam stejného jména | Zda obecný slib platí i při migraci |

- [ ] Každý důležitý požadavek má podklad a ověřitelný výsledek. Úspěch má i odpovídající kontrolu zamítnutí či mezní hodnoty, když může nastat.
- [ ] Každý popsaný stav má dosažitelný vstup a určený další krok nebo ukončení. Výjimky nezůstaly jen v poznámkách či obrázcích.
- [ ] Ověř soulad mezi kapitolami, externím kontraktem a staršími rozhodnutími. Spočítání identifikátorů odhalí některé ztráty při přepisu, nikoli změnu významu.

## 4. Zapiš pouze doložitelné nálezy

| Závažnost | Rozhodovací pravidlo | Výsledek |
| --- | --- | --- |
| Blokuje | Nelze bezpečně určit výsledek pro daný rozsah, hrozí ztráta dat nebo neoprávněný účinek. | Pojmenuj přesně blokovanou část a požadované rozhodnutí. |
| Vyžaduje opravu | Dohodnuté pravidlo lze dohledat, ale text, ověření či rozhraní je neúplné nebo zavádějící. | Uveď nejmenší opravu a jak ji znovu prověřit. |
| Doporučení | Význam je jednoznačný, dá se zlepšit orientace nebo údržba. | Navrhni úpravu se zdůvodněním. |

Nález zahrnuje místo, důkaz, konkrétní situaci, rozdíl ve výsledku, dopad, návrh opravy nebo otázku a podmínku uzavření. Pokud je stejný problém na více místech, spoj je do jednoho nálezu. Již evidovanou otázku označ jako známou závislost. Formulaci, která se recenzentovi pouze méně líbí, neoznačuj za vadu.

**Připraveno** použij pro posouzený rozsah bez nevyřešených závazných nálezů. **Připraveno částečně** vyžaduje jednoznačnou hranici nezávislé práce. **Čeká na rozhodnutí nebo opravu** použij tam, kde chybí bezpečný výklad. **Neověřeno** označuje chybějící důkaz či neprovedenou kontrolu. Jde o doporučení recenzenta. Formální schválení náleží odpovědnému člověku.

## 5. Zkontroluj opravu a srozumitelnost

Po úpravě zopakuj původní protipříklad a jeden sousední případ, který má zůstat beze změny. Zkontroluj návazné tabulky, rozhodnutí, odkazy a testy. Ulož, kdo ověřil kterou revizi a co zůstává otevřené.

U nové šablony nebo sporné kapitoly dej lidem z produktu, vývoje a QA stejnou verzi. Bez napovídání je nech vyřešit realistický úkol a vlastními slovy vysvětlit pravidlo. Pak změň jeden vstup. Zaznamenej první zvolenou kapitolu, závěr, citované místo, případné váhání a potřebu pomoci. Očekávanou odpověď nech u moderátora.

- Chybná první kapitola ukazuje na navigaci či nadpis.
- Správná pasáž a rozdílné závěry ukazují na nejasný text nebo neuzavřené rozhodnutí.
- Správná parafráze a chybná aplikace na nový vstup ukazuje na chybějící hranici pravidla.

U citlivého pravidla vyšetři každou zásadní odchylku. Z malého testu neodvozuj procento úspěšnosti všech budoucích čtenářů. Postup využívá [parafrázování podle Digital.gov](https://digital.gov/guides/plain-language/test/paraphrase-testing) a [moderované testování GOV.UK](https://www.gov.uk/service-manual/user-research/using-moderated-usability-testing).
