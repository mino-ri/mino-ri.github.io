#!/usr/bin/env node
// Satu Kitan 辞書ツール (依存なし)
// 使い方: node .claude/skills/satukitan-word/scripts/satu.mjs <command> [args...]
//   check                 dictionary.csv の形式・整合性を検査する
//   parse <word>...       単語を音節・合成パーツに分解し、各音節のイメージと既存語を表示する
//   search <text>...      意味 (日本語・英語) に text を含む既存語を検索する
//   syllable <syl>...     音節 (例: po, pya) のイメージと、その音節を含む既存語を表示する
//   free [syl...]         イメージ未割り当ての音節を一覧する (引数があればその音節で始まる語の空きも調べる)
import { readFileSync } from "node:fs"
import { dirname, resolve } from "node:path"
import { fileURLToPath } from "node:url"

const here = dirname(fileURLToPath(import.meta.url))
const root = resolve(here, "../../../..")
const dir = resolve(root, "satukitan")

const COLS = [
    "word", "type", "params", "title", "explain", "noun", "verb", "mod", "conj",
    "titleEn", "explainEn", "nounEn", "verbEn", "modEn", "conjEn", "antonym",
]
const TYPES = ["名称", "過程", "結果", "状態", "機能", "補助", "合成"]
const PARAMS = /^(0|1|2|0\+|1\+|2\+|[012]～[12])$/
const CONSONANTS = "mpbfntdsqkghrzxw"
const VOWELS = ["ya", "yu", "yo", "ye", "a", "u", "o", "e", "i"]

function readText(name) {
    return readFileSync(resolve(dir, name), "utf8")
}

function loadDictionary() {
    const text = readText("dictionary.csv")
    const rows = text.split("\n").map((line, i) => {
        const cells = line.split("\t")
        const entry = { line: i + 1, cells }
        COLS.forEach((c, j) => (entry[c] = cells[j] ?? ""))
        return entry
    })
    return { text, rows }
}

function loadImages() {
    const one = new Map()
    for (const line of readText("one_letter_image.csv").split(/\r?\n/).slice(1)) {
        const [k, ...v] = line.split(",")
        if (k) one.set(k, v.join(","))
    }
    const two = new Map()
    for (const line of readText("two_letter_image.csv").split(/\r?\n/).slice(1)) {
        const [k, image = "", anti = ""] = line.split(",")
        if (k) two.set(k, { image, anti })
    }
    return { one, two }
}

// 単語を合成パーツ → 音節に分解する。失敗時は error を返す
function parseWord(word) {
    let w = word
    let number = false
    if (w.startsWith("#")) {
        number = true
        w = w.slice(1)
    }
    const parts = [[]]
    let i = 0
    const vowelAt = (p) => VOWELS.find((v) => w.startsWith(v, p))
    while (i < w.length) {
        const c = w[i]
        const v0 = vowelAt(i)
        if (v0) {
            parts[parts.length - 1].push(v0)
            i += v0.length
            continue
        }
        if (CONSONANTS.includes(c)) {
            const v = vowelAt(i + 1)
            if (v) {
                parts[parts.length - 1].push(c + v)
                i += 1 + v.length
                continue
            }
            if (w[i + 1] === "v") {
                parts[parts.length - 1].push(c + "v")
                i += 2
                continue
            }
            if (c === "s" && i > 0 && i + 1 < w.length) {
                parts.push([])
                i += 1
                continue
            }
            return { error: `位置 ${i + 1} の子音 '${c}' の後に母音がありません` }
        }
        if (c === "v") {
            parts[parts.length - 1].push("v")
            i += 1
            continue
        }
        return { error: `使用できない文字 '${c}' があります` }
    }
    if (parts.some((p) => p.length === 0)) return { error: "空の合成パーツがあります" }
    return { number, parts }
}

function syllableImage(syl, images) {
    const two = images.two.get(syl)
    if (two && two.image) return two.image + (two.anti ? ` (↔${two.anti})` : "")
    const c = syl.length > 1 && CONSONANTS.includes(syl[0]) ? syl[0] : ""
    const v = c ? syl.slice(1) : syl
    const ci = c ? images.one.get(c) ?? "?" : ""
    const vi = images.one.get(v) ?? (v === "v" ? "0・無" : "?")
    return `(未割当) ${c ? `${c}:${ci} + ` : ""}${v}:${vi}`
}

function cmdCheck() {
    const { text, rows } = loadDictionary()
    const errors = []
    const warns = []
    if (text.endsWith("\n")) errors.push("ファイル末尾に改行があります (空行が単語として読み込まれます)")
    if (text.includes("\r")) errors.push("CR (\\r) が含まれています。改行は LF のみにしてください")
    const byWord = new Map()
    for (const r of rows) {
        const at = `L${r.line} ${r.word || "(空)"}`
        if (r.cells.length !== 16) errors.push(`${at}: 列数が ${r.cells.length} です (16 列必要)`)
        if (!r.word) continue
        if (byWord.has(r.word)) errors.push(`${at}: L${byWord.get(r.word).line} と重複しています`)
        else byWord.set(r.word, r)
        const p = parseWord(r.word)
        if (p.error) errors.push(`${at}: 綴りが不正 (${p.error})`)
        if (!TYPES.includes(r.type)) errors.push(`${at}: 意味種 '${r.type}' が不明です`)
        if (!PARAMS.test(r.params.replace("〜", "～"))) errors.push(`${at}: 目的語数 '${r.params}' が不正です`)
        if (r.params.includes("〜")) warns.push(`${at}: 目的語数に波ダッシュ '〜' (U+301C) が使われています ('～' U+FF5E を使ってください)`)
        if (!r.title) errors.push(`${at}: 見出し (4 列目) が空です`)
        if (!r.titleEn) warns.push(`${at}: 英語見出し (10 列目) が空です`)
        if (r.type === "過程" && !/k(a|u|i|o|e|ya|yu|yo|ye)$|ti$|ki$/.test(r.word)) warns.push(`${at}: 過程語ですが最終音節の子音が k ではありません`)
        if (r.type === "結果" && !/t(a|u|i|o|e|ya|yu|yo|ye)$/.test(r.word)) warns.push(`${at}: 結果語ですが最終音節の子音が t ではありません`)
        for (const c of r.cells) {
            if (c !== c.trim()) warns.push(`${at}: 前後に空白のあるセルがあります: '${c}'`)
        }
    }
    for (const r of rows) {
        if (!r.word) continue
        const at = `L${r.line} ${r.word}`
        if (r.antonym) {
            const a = byWord.get(r.antonym)
            if (!a) errors.push(`${at}: 対義語 '${r.antonym}' が辞書にありません`)
            else if (a.antonym !== r.word) warns.push(`${at}: 対義語 '${r.antonym}' 側の対義語は '${a.antonym}' です (相互になっていません)`)
        }
        for (const col of ["explain", "explainEn"]) {
            for (const m of r[col].matchAll(/\{(([a-z]+?)[sfv]?)\}/g)) {
                if (!byWord.has(m[2])) errors.push(`${at}: ${col} の参照 {${m[1]}} のリンク先 '${m[2]}' が辞書にありません`)
            }
        }
    }
    for (const w of warns) console.log("WARN  " + w)
    for (const e of errors) console.log("ERROR " + e)
    console.log(`\n${rows.length} 語, エラー ${errors.length} 件, 警告 ${warns.length} 件`)
    process.exitCode = errors.length ? 1 : 0
}

function describe(r) {
    return `${r.word}\t[${r.type}-${r.params}] ${r.title} / ${r.titleEn}${r.antonym ? `  ↔${r.antonym}` : ""}`
}

function cmdParse(words) {
    const { rows } = loadDictionary()
    const images = loadImages()
    const byWord = new Map(rows.map((r) => [r.word, r]))
    for (const word of words) {
        console.log(`■ ${word}`)
        const hit = byWord.get(word)
        console.log(hit ? `  既存: ${describe(hit)}` : "  既存: なし")
        const p = parseWord(word)
        if (p.error) {
            console.log(`  綴りエラー: ${p.error}`)
            continue
        }
        for (const part of p.parts) {
            const joined = part.join("")
            const ph = byWord.get(joined)
            if (p.parts.length > 1) console.log(`  パーツ ${joined}: ${ph ? describe(ph) : "(辞書になし)"}`)
            for (const syl of part) console.log(`    ${syl}\t${syllableImage(syl, images)}`)
        }
    }
}

function cmdSearch(terms) {
    const { rows } = loadDictionary()
    const cols = ["title", "explain", "noun", "verb", "mod", "conj", "titleEn", "explainEn", "nounEn", "verbEn", "modEn", "conjEn"]
    for (const t of terms) {
        const q = t.toLowerCase()
        console.log(`■ "${t}"`)
        const hits = rows.filter((r) => cols.some((c) => r[c].toLowerCase().includes(q)))
        if (hits.length === 0) console.log("  該当なし")
        for (const r of hits) console.log("  " + describe(r))
    }
}

function cmdSyllable(syls) {
    const { rows } = loadDictionary()
    const images = loadImages()
    for (const syl of syls) {
        console.log(`■ ${syl}\t${syllableImage(syl, images)}`)
        for (const r of rows) {
            const p = parseWord(r.word)
            if (!p.error && p.parts.some((part) => part.includes(syl))) console.log("  " + describe(r))
        }
    }
}

function cmdFree(prefixes) {
    const { rows } = loadDictionary()
    const images = loadImages()
    const words = new Set(rows.map((r) => r.word))
    if (prefixes.length === 0) {
        const free = [...images.two].filter(([, v]) => !v.image).map(([k]) => k)
        console.log(`イメージ未割り当ての音節 (${free.length}):`)
        console.log(free.join(" "))
        return
    }
    const sylls = [...images.two.keys()]
    for (const pre of prefixes) {
        const used = sylls.filter((s) => words.has(pre + s))
        const unused = sylls.filter((s) => !words.has(pre + s))
        console.log(`■ ${pre} + 1音節: 使用済み ${used.length} / 未使用 ${unused.length}`)
        console.log("  使用済み: " + used.map((s) => pre + s).join(" "))
    }
}

const [cmd, ...args] = process.argv.slice(2)
switch (cmd) {
    case "check": cmdCheck(); break
    case "parse": cmdParse(args); break
    case "search": cmdSearch(args); break
    case "syllable": cmdSyllable(args); break
    case "free": cmdFree(args); break
    default:
        console.log("usage: satu.mjs check | parse <word>... | search <text>... | syllable <syl>... | free [prefix...]")
        process.exitCode = 2
}
