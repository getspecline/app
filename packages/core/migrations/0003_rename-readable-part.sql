-- Sections of the readable part are now the product part; the implementation part is new.
UPDATE "sections" SET "part" = 'product' WHERE "part" = 'readable';
