# Our Family version 1 exchange format

Use sample.json for a full fictional example. Return one UTF-8 JSON object with numeric version 1 and arrays people, links and claims. Send no invitation tokens or private keys. For a first import, choose Replace after exporting the current archive. Append requires unused IDs. Repeating an ID aborts the import. For each row generate a stable unique string id of 1 to 80 ASCII letters, digits, underscores or hyphens. References must be exact. Keep unknowns unknown.

## people

- name is a required display string. Preserve English transliterations and original spelling in native. Put nicknames and other variants in aliases, separated by commas. Use empty strings for unknown native, aliases and story.
- birthName and birthNative are optional full names at birth in English and Macedonian Cyrillic. Preserve an unchanged birth name if known. Leave unknowns blank. Do not infer these from spouses or nicknames.
- formerSurnames is an optional array of up to 50 previous surnames, in chronological order when known. Keep compound surnames together. For example, use `"formerSurnames": ["Markovska", "Trajkovska"]`. Each name can contain up to 200 characters. The edit form separates surnames with commas.
- GEDCOM export marks birth names with TYPE BIRTH. Former surnames use TYPE OTHER with PHRASE Former surname. Other programs may treat these as alternate names. Keep the JSON for exact interchange.
- status is Living, Deceased or Unknown. Do not infer living status solely from missing death information.
- root is numeric 1 for the initial generation including deceased siblings of current elders. Use 0 otherwise. Include at least one root in each import. The admin updates this choice as generations change.
- story is plain text up to 12,000 characters. Omit avatar for real people.

## links

a and b are people IDs. Use one row for a pair per kind. For Parent, Adoptive parent and Stepparent, a is the parent and b the child. Include each known parent separately. Leave unknown parents out. Siblings can be inferred from parents. Explicit Sibling and Half-sibling are also supported. The other symmetric kinds are Spouse, Partner, Divorced and Former partner. Use detail for dates or other notes. Do not duplicate people across partnerships.

## claims

Each row has person (ID), fact, value, source, confidence and preferred. fact must be Birth date, Birthplace, Death date, Place of death, Occupation, Residence, Gender or Other. Preserve exact and uncertain wording as text. One source per claim. Identify the document, page or interview in source. Use Low, Medium or High confidence. Include exactly one preferred value per person and fact with numeric preferred 1. Use 0 on other records. Preserve competing accounts separately. Never invent source evidence.

## Scope

JSON uploads import genealogy records only. Media and tags in an export describe the separate files in the full ZIP. Restore media through storage recovery or upload them again. GEDCOM is a basic interchange subset for individuals, families, names, event dates, places, and notes. It can flatten roles, lose adoption details, variants, dates and citations, and duplicate notes. Review a test import before any migration. Keep the JSON and original source files.
