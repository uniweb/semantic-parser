import { processGroups } from "../../src/processors/groups.js";
import {
    dividerGroups,
    headingGroups,
    nestedHeadings,
    multipleH1s,
    academicExperience,
    subtitleAndItems,
    complexHierarchy,
    simpleList,
    skippedLevels,
    taggedJsonBlocks,
    taggedYamlBlocks,
    untaggedCodeBlocks,
    unparsedTaggedBlock,
    mixedCodeBlocks,
    bodyBeforeHeadings,
    consecutiveH1s,
    consecutiveH1sWithSubtitle,
    pretitleWithConsecutiveH1s,
    consecutiveH3Items,
    skippedLevelConsecutive,
    skippedLevelH2toH4,
} from "../fixtures/groups.js";
import { processSequence } from "../../src/processors/sequence.js";

describe("processGroups", () => {
    test("handles divider-based groups", () => {
        const sequence = processSequence(dividerGroups);
        const result = processGroups(sequence);

        // First group becomes main (flat at root)
        expect(result.title).toBeTruthy();
        expect(result.items).toHaveLength(2);
    });

    test("handles heading-based groups", () => {
        const sequence = processSequence(headingGroups);
        const result = processGroups(sequence);

        // Main content is now flat at root level
        expect(result.title).toBe("Features");
        expect(result.items).toHaveLength(2);
        expect(result.items[0].title).toBe("Feature One");
    });

    test("correctly processes nested headings", () => {
        const sequence = processSequence(nestedHeadings);
        const result = processGroups(sequence);

        // The staircase headline: each further one-step descent is another
        // subtitle LINE, so a three-line header (title + two descending
        // lines) is expressible. Nothing spills into the headings[] overflow.
        expect(result.pretitle).toBe("WELCOME");
        expect(result.title).toBe("Main Title");
        expect(result.subtitle).toEqual(["Subtitle", "Subsubtitle"]);
        expect(result.headings).toHaveLength(0);
    });

    test("handles multiple H1s by not creating main content", () => {
        const sequence = processSequence(multipleH1s);
        const result = processGroups(sequence);

        // No main means empty root title, all content in items
        expect(result.title).toBe("");
        expect(result.items).toHaveLength(2);
        expect(result.items[0].title).toBe("First H1");
        expect(result.items[1].title).toBe("Second H1");
    });

    test("handles Resume Pattern (H1 -> H2 Item -> H2 Item)", () => {
        // Case: H2s should NOT merge into H1, because they are peers (siblings)
        const sequence = processSequence(academicExperience);
        const result = processGroups(sequence);

        expect(result.title).toBe("Academic Experience");
        // Should NOT have "Ph.D. in CS" as subtitle
        expect(result.subtitle).not.toBe("Ph.D. in CS");

        // The H2s should become separate items
        expect(result.items).toHaveLength(2);
        expect(result.items[0].title).toBe("Ph.D. in CS");
        expect(result.items[0].subtitle).toBe("2014-2018"); // H3 becomes subtitle of item
        expect(result.items[1].title).toBe("Masters in Data");
    });

    test("a bodiless run under the title joins the headline (staircase)", () => {
        // [H1, H2, H2, H3, H2, H3]: with nothing between them, the same-size
        // and one-step headings all continue the headline — subtitle lines —
        // until Facebook steps back up and starts an item. This is the
        // language's one uniform misfire when the entries were MEANT as
        // items; the canonical spellings are a lead paragraph, a divider, or
        // two-step entries (see intent-corpus stepped-items-under-subtitle).
        const sequence = processSequence(subtitleAndItems);
        const result = processGroups(sequence);

        expect(result.title).toBe("Work History");
        expect(result.subtitle).toEqual([
            "A summary of my roles.",
            "Google",
            "2020-Present",
        ]);

        expect(result.items).toHaveLength(1);
        expect(result.items[0].title).toBe("Facebook");
        expect(result.items[0].subtitle).toBe("2018-2020");
    });

    test("handles complex hierarchy (pretitle + contiguous descending run)", () => {
        const sequence = processSequence(complexHierarchy);
        const result = processGroups(sequence);

        expect(result.pretitle).toBe("INTRO");
        expect(result.title).toBe("About Me");

        // All contiguous same-size and one-step headings continue the
        // headline. Items require a body break, a divider, or a two-step
        // drop — none of which this run contains.
        expect(result.subtitle).toEqual(["Short Bio", "My Hobbies", "Reading"]);
        expect(result.items).toHaveLength(0);
    });

    test("handles simple lists with no main container", () => {
        // Case: Just H2 -> H2. No H1 to act as parent.
        const sequence = processSequence(simpleList);
        const result = processGroups(sequence);

        // Should not try to force the first item to be "Main"
        // because both items are Level 2 (Peers).
        expect(result.title).toBe("");
        expect(result.items).toHaveLength(2);
        expect(result.items[0].title).toBe("Apple");
        expect(result.items[1].title).toBe("Banana");
    });

    test("handles divider-separated skipped levels (H1 --- H3 H3)", () => {
        const sequence = processSequence(skippedLevels);
        const result = processGroups(sequence);

        expect(result.title).toBe("Skills");
        // Divider separates H1 from H3s; consecutive same-level H3s
        // merge into a single item title array
        expect(result.items).toHaveLength(1);
        expect(result.items[0].title).toEqual(["JavaScript", "Python"]);
    });

    test("routes tagged JSON code blocks to data object", () => {
        const sequence = processSequence(taggedJsonBlocks);
        const result = processGroups(sequence);

        expect(result.title).toBe("Navigation");
        expect(result.data).toBeDefined();
        expect(result.data["nav-links"]).toEqual([
            { label: "Home", href: "/" },
            { label: "About", href: "/about" },
        ]);
        expect(result.data["settings"]).toEqual({
            theme: "dark",
            showLogo: true,
        });
    });

    test("routes tagged YAML code blocks to data object", () => {
        const sequence = processSequence(taggedYamlBlocks);
        const result = processGroups(sequence);

        expect(result.title).toBe("Config");
        expect(result.data["site-config"]).toEqual({
            title: "My Site",
            theme: "dark",
            features: ["seo", "analytics"],
        });
    });

    test("an unparsed tagged block still routes, carrying raw text", () => {
        // The semantic parser parses nothing — it walks what content-reader
        // built. A tagged block the reader could parse arrives as a `dataBlock`
        // with `attrs.data` (the two tests above); this shape is what it emits
        // when parsing FAILED, so re-parsing here could only fail again. It
        // used to run a YAML parser at runtime, which pinned the whole `yaml`
        // package into every site's bundle.
        const sequence = processSequence(unparsedTaggedBlock);
        const result = processGroups(sequence);

        expect(result.data["site-config"]).toBe("title: My Site\n  bad: [indent");
    });

    test("untagged code blocks are not parsed as data", () => {
        const sequence = processSequence(untaggedCodeBlocks);
        const result = processGroups(sequence);

        expect(result.title).toBe("Example");
        // Untagged blocks don't go to data
        expect(result.data).toEqual({});
        // They stay in sequence for display
        expect(result.sequence).toBeUndefined(); // sequence is at parser level, not groups
    });

    test("handles mixed tagged and untagged code blocks", () => {
        const sequence = processSequence(mixedCodeBlocks);
        const result = processGroups(sequence);

        expect(result.title).toBe("Component");
        // Tagged goes to data (parsed)
        expect(result.data["team-member"]).toEqual({
            name: "Sarah",
            role: "Engineer",
        });
        // Untagged does NOT go to data
        expect(Object.keys(result.data)).toHaveLength(1);
    });

    test("promotes body content before first heading to main content", () => {
        const sequence = processSequence(bodyBeforeHeadings);
        const result = processGroups(sequence);

        // Tagline paragraph should be main content, not an empty-titled first item
        expect(result.title).toBe("");
        expect(result.paragraphs.length).toBeGreaterThan(0);
        expect(result.paragraphs[0]).toContain("Tagline");

        // H3s become items
        expect(result.items).toHaveLength(2);
        expect(result.items[0].title).toBe("Column 1");
        expect(result.items[1].title).toBe("Column 2");
    });

    test("merges consecutive same-level headings into title array", () => {
        const sequence = processSequence(consecutiveH1s);
        const result = processGroups(sequence);

        expect(result.title).toEqual(["Build the future", "with confidence"]);
        expect(result.paragraphs[0]).toContain("The platform for modern teams.");
        expect(result.items).toHaveLength(0);
    });

    test("merges consecutive H1s with H2 subtitle", () => {
        const sequence = processSequence(consecutiveH1sWithSubtitle);
        const result = processGroups(sequence);

        expect(result.title).toEqual(["Build the future", "with confidence"]);
        expect(result.subtitle).toBe("The platform for modern teams");
    });

    test("handles pretitle with consecutive H1s", () => {
        const sequence = processSequence(pretitleWithConsecutiveH1s);
        const result = processGroups(sequence);

        expect(result.pretitle).toBe("Our Mission");
        expect(result.title).toEqual(["Build the future", "with confidence"]);
    });

    test("merges consecutive same-level H3s in items", () => {
        const sequence = processSequence(consecutiveH3Items);
        const result = processGroups(sequence);

        expect(result.title).toBe("Features");
        expect(result.items).toHaveLength(2);
        // First item: two consecutive H3s merged into title array
        expect(result.items[0].title).toEqual(["Fast", "Blazing fast"]);
        expect(result.items[0].paragraphs[0]).toContain("Speed is our priority.");
        // Second item: single H3
        expect(result.items[1].title).toBe("Secure");
    });

    test("does not group headings that skip levels (H1 -> H3)", () => {
        const sequence = processSequence(skippedLevelConsecutive);
        const result = processGroups(sequence);

        expect(result.title).toBe("Features");
        expect(result.subtitle).toBe(""); // H3 NOT grouped as subtitle
        expect(result.items).toHaveLength(2);
        expect(result.items[0].title).toBe("Speed");
        expect(result.items[0].paragraphs[0]).toContain("blazingly fast");
        expect(result.items[1].title).toBe("Security");
        expect(result.items[1].paragraphs[0]).toContain("Enterprise-grade");
    });

    test("does not group headings that skip levels (H2 -> H4)", () => {
        const sequence = processSequence(skippedLevelH2toH4);
        const result = processGroups(sequence);

        expect(result.title).toBe("Overview");
        expect(result.subtitle).toBe("");
        expect(result.items).toHaveLength(2);
        expect(result.items[0].title).toBe("Detail A");
        expect(result.items[1].title).toBe("Detail B");
    });

    test("a form's data is a tagged data block, at data[<tag>] — no `form` element is routed", () => {
        // ⛔ Until 2026-10-18 a `form` element — the editor's form node, read by
        // the sequence — landed at data[<schema id>], else at data.form. Nothing
        // emits one now: the editor writes `dataBlock` (frontend, 2026-10-18).
        const sequence = [
            { type: "heading", level: 1, text: "Hero", children: [], attrs: { level: 1 } },
            { type: "dataBlock", tag: "stats", data: [{ number: "42", text: "Users" }] },
            { type: "form", schemaId: "side-content", data: { for: "news" }, attrs: {} },
        ];
        const result = processGroups(sequence);
        expect(result.data).toEqual({ stats: [{ number: "42", text: "Users" }] });
    });

    test("child_block does not appear in images, icons, or links", () => {
        const sequence = [
            { type: "heading", level: 1, text: "Title", children: [], attrs: { level: 1 } },
            { type: "paragraph", text: "Some content", children: [], attrs: undefined },
            { type: "child_block", refId: "inline_0" },
            { type: "image", attrs: { src: "photo.jpg", role: "image" } },
        ];
        const result = processGroups(sequence);

        expect(result.title).toBe("Title");
        expect(result.images).toHaveLength(1);
        expect(result.images[0].src).toBe("photo.jpg");
        // child_block should NOT be in images, icons, links, or paragraphs
        expect(result.icons).toHaveLength(0);
        expect(result.links).toHaveLength(0);
    });
});

describe("a snippet's code is its text as written", () => {
    // `content.snippets[].code` — what a foundation draws a code sample from.
    test("never HTML-escaped", async () => {
        const { parseContent } = await import("../../src/index.js");
        const doc = { type: "doc", content: [{ type: "codeBlock", attrs: { language: "html" }, content: [{ type: "text", text: "<a href=\"/x\">&</a>" }] }] };
        expect(parseContent(doc).snippets).toEqual([{ language: "html", code: "<a href=\"/x\">&</a>" }]);
    });
});

// A picture written above a section's title is in the section's group (`isBannerImage`, which
// `splitBySlices` merges), and the title is read after it. From 2026-08-20 (the staircase headline)
// until 2026-12-09 the headline was read only from a group's first element, so a section written
// `![Hero](hero.jpg){role=banner}` then `# Welcome` had no title, its heading in `headings`.
describe("a picture above the section's title", () => {
    const heading = (level, text) => ({ type: "heading", level, text, children: [], attrs: { level } });
    const paragraph = (text) => ({ type: "paragraph", text, children: [], attrs: undefined });
    const picture = { type: "image", attrs: { src: "hero.jpg", role: "banner" } };

    test("is the section's picture, and the title is read after it", () => {
        const result = processGroups([picture, heading(1, "Welcome"), paragraph("Text")]);
        expect(result.title).toBe("Welcome");
        expect(result.headings).toEqual([]);
        expect(result.images.map((i) => i.src)).toEqual(["hero.jpg"]);
        expect(result.paragraphs).toEqual(["Text"]);
    });

    test("keeps the whole headline, and the items after it", () => {
        const result = processGroups([
            { type: "image", attrs: { src: "hero.jpg", role: "image" } },
            heading(2, "Pre"),
            heading(1, "Title"),
            heading(2, "Sub"),
            paragraph("Text"),
            heading(3, "Item"),
            paragraph("Body"),
        ]);
        expect([result.pretitle, result.title, result.subtitle]).toEqual(["Pre", "Title", "Sub"]);
        expect(result.items.map((i) => i.title)).toEqual(["Item"]);
    });

    test("with no title after it, opens a section of text", () => {
        const result = processGroups([picture, paragraph("Just text")]);
        expect(result.title).toBe("");
        expect(result.images).toHaveLength(1);
        expect(result.paragraphs).toEqual(["Just text"]);
    });
});
