# Skilly pro tvorbu a review

[Znalostní báze](README.md) · [Rozhovor před psaním](discovery.md) · [Náhled](preview.md)

Ve Specline otevři **Your agents → Install spec skills**. Zkopíruj prompt do agenta, který podporuje skilly. Agent nainstaluje oba skilly pro všechny tvoje projekty. Každý obsahuje vlastní kopii pravidel z této složky. Při aktualizaci použij stejný prompt. Pokud se soubory liší, agent si před nahrazením vyžádá souhlas.

Rozhovor, pracovní podklady a výstup review zůstávají mimo publikovaný text.

## Od nápadu ke specifikaci

[`$specline-write-spec`](../../skills/specline-write-spec/SKILL.md) použij v repozitáři produktu, který chceš popsat. Pokud je kód jinde, připoj jeho cestu. Stačí zadat cíl a hranice, které už znáš.

> $specline-write-spec Vlastník chce externímu konzultantovi zpřístupnit rozpracovanou specifikaci jen ke čtení, bez účtu. Zatím jde o první verzi bez komentářů. Připrav lokální návrh a proklikávatelný náhled.

Autor ujasní záměr, projde existující produkt a rozliší fakta od voleb. V příkladu je otázkou k rozhodnutí, zda odkaz ukáže konkrétní uloženou verzi, nejnovější uloženou verzi nebo živé psaní. Odpověď ovlivní, jaká data smí čtenář vidět po další editaci. [Postup rozhovoru](discovery.md) určuje, kdy má autor položit další otázku a kdy už může psát.

Při revizi odkaž na dosavadní dokument. Nově vyjasňuj dotčené větve. Uveď, pokud chceš jen rozhovor, pracovní verzi s otevřenými místy nebo konkrétní cíl publikace.

## Nezávislé review

[`$specline-review-spec`](../../skills/specline-review-spec/SKILL.md) použij nad konkrétní revizí. Pro nezávislý pohled předej recenzentovi dokument, podklady a cíl review bez předchozího verdiktu.

> $specline-review-spec Prověř návrh sdílení vůči současnému kódu. Zaměř se na hranice přístupu po změně revize a po zrušení odkazu. Uveď, které části lze implementovat a co vyžaduje rozhodnutí. Specifikaci zatím neměň.

Recenzent rozliší rozpor, chybějící rozhodnutí, známou závislost a doporučení k přehlednosti. U dalšího průchodu ověří opravené případy i sousední chování.

## Závislosti a vývoj

Pro rozhovor a kontrolu stačí přístup k relevantním souborům. Pro lokální HTML náhled potřebuješ Node.js 22.18 nebo novější. Stažený balíček obsahuje generátor i jeho knihovny. Pro zápis do živého pracovního prostoru připoj agenta přes MCP.

Zdrojové složky jsou v `skills/`. Odkaz `references` u každého skillu vede do `docs/specifications/`. Pro lokální použití v jiném projektu lze v `$CODEX_HOME/skills` (výchozí `~/.codex/skills`) vytvořit symbolické odkazy na obě složky. Zachovej celý checkout Specline a při přesunu aktualizuj odkazy.

Při vývoji přes symbolické odkazy oba skilly čtou společné zdrojové soubory a generátor HTML používá balíčky nainstalované v checkoutu Specline.
