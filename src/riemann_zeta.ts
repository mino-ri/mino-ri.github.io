import { clearChildren, setCenter, createCircle, createLine, createText } from "./svg_generator.js"

// ---- Complex number helpers ----

type Complex = [re: number, im: number]

function cAdd(a: Complex, b: Complex): Complex {
    return [a[0] + b[0], a[1] + b[1]]
}

function cSub(a: Complex, b: Complex): Complex {
    return [a[0] - b[0], a[1] - b[1]]
}

function cMul(a: Complex, b: Complex): Complex {
    return [a[0] * b[0] - a[1] * b[1], a[0] * b[1] + a[1] * b[0]]
}

function cDiv(a: Complex, b: Complex): Complex {
    const denom = b[0] * b[0] + b[1] * b[1]
    return [(a[0] * b[0] + a[1] * b[1]) / denom, (a[1] * b[0] - a[0] * b[1]) / denom]
}

function cPow(base: number, s: Complex): Complex {
    // base^s = e^(s * ln(base))  (base > 0)
    const lnBase = Math.log(base)
    const re = s[0] * lnBase
    const im = s[1] * lnBase
    const expRe = Math.exp(re)
    return [expRe * Math.cos(im), expRe * Math.sin(im)]
}

function cExp(z: Complex): Complex {
    const expRe = Math.exp(z[0])
    return [expRe * Math.cos(z[1]), expRe * Math.sin(z[1])]
}

function cGamma(z: Complex): Complex {
    // Lanczos approximation  g=7, n=9
    const p = [
        0.99999999999980993,
        676.5203681218851,
        -1259.1392167224028,
        771.32342877765313,
        -176.61502916214059,
        12.507343278686905,
        -0.13857109526572012,
        9.9843695780195716e-6,
        1.5056327351493116e-7,
    ]

    if (z[0] < 0.5) {
        // reflection formula: Γ(z) = π / (sin(πz) · Γ(1-z))
        const sinPiZ = cDiv(
            cSub(cExp(cMul([0, Math.PI], z)), cExp(cMul([0, -Math.PI], z))),
            [0, 2],
        )
        const g1mz = cGamma(cSub([1, 0], z))
        return cDiv([Math.PI, 0], cMul(sinPiZ, g1mz))
    }

    const zShifted: Complex = [z[0] - 1, z[1]]
    let x: Complex = [p[0]!, 0]
    for (let i = 1; i < p.length; i++) {
        x = cAdd(x, cDiv([p[i]!, 0], cAdd(zShifted, [i, 0])))
    }

    const t: Complex = cAdd(zShifted, [7.5, 0])
    // sqrt(2π) * t^(z+0.5) * e^(-t) * x
    const halfExp: Complex = cAdd(zShifted, [0.5, 0])
    // t^halfExp = e^(halfExp * ln(t))
    const lnT: Complex = [Math.log(Math.sqrt(t[0] * t[0] + t[1] * t[1])), Math.atan2(t[1], t[0])]
    const tPow = cExp(cMul(halfExp, lnT))
    const eMt = cExp([-t[0], -t[1]])

    return cMul(cMul([Math.sqrt(2 * Math.PI), 0], tPow), cMul(eMt, x))
}

// ---- Analytic continuation of ζ(s) ----

function zetaPartialSums(s: Complex, n: number): Complex[] {
    const sums: Complex[] = []
    let acc: Complex = [0, 0]
    for (let k = 1; k <= n; k++) {
        acc = cAdd(acc, cDiv([1, 0], cPow(k, s)))
        sums.push([acc[0], acc[1]])
    }
    return sums
}

function zetaAnalytic(s: Complex): Complex {
    // Re(s) < 0.5: functional equation ζ(s) = 2^s π^{s-1} sin(πs/2) Γ(1-s) ζ(1-s)
    // Borwein の η 級数は Re(s) が負のとき (k+1)^{-s} が爆発し精度が壊滅するため、
    // 関数等式で Re(1-s) > 0.5 側に写してから計算する。
    if (s[0] < 0.5) {
        const s1: Complex = [1 - s[0], -s[1]]
        const zs1 = zetaAnalytic(s1)
        const twoS = cPow(2, s)
        const piS1 = cPow(Math.PI, [s[0] - 1, s[1]])
        const sinHalf = cDiv(
            cSub(cExp(cMul([0, Math.PI / 2], s)), cExp(cMul([0, -Math.PI / 2], s))),
            [0, 2],
        )
        const gamma1ms = cGamma(s1)
        return cMul(cMul(cMul(twoS, piS1), sinHalf), cMul(gamma1ms, zs1))
    }

    // Re(s) >= 0.5: η(s) via alternating series acceleration (Borwein, n=18)
    const N = 18
    const d: number[] = new Array(N + 1)
    d[0] = 1
    for (let k = 1; k <= N; k++) {
        d[k] = d[k - 1]! + (factorial(N + k - 1) * Math.pow(4, k)) /
            (factorial(N - k) * factorial(2 * k))
    }
    const dN = d[N]!

    let eta: Complex = [0, 0]
    for (let k = 0; k <= N; k++) {
        const sign = (k % 2 === 0) ? 1 : -1
        const coeff = sign * (d[k]! - dN) / dN
        const term = cDiv([1, 0], cPow(k + 1, s))
        eta = cAdd(eta, [coeff * term[0], coeff * term[1]])
    }
    eta = [-eta[0], -eta[1]]

    // ζ(s) = η(s) / (1 - 2^{1-s})
    const twoFactor = cSub([1, 0], cPow(2, [1 - s[0], -s[1]]))

    // s ≈ 1 (極) では分母が 0 に近づく
    if (twoFactor[0] * twoFactor[0] + twoFactor[1] * twoFactor[1] < 1e-12) {
        return [1e6, 0]
    }

    return cDiv(eta, twoFactor)
}

function factorial(n: number): number {
    let r = 1
    for (let i = 2; i <= n; i++) r *= i
    return r
}

// ---- SVG coordinate mapping ----
// svg_generator の createCircle/createLine 等は引数に centerX/centerY を加算する。
// setCenter(halfView, halfView) としているので、渡す座標は中心を原点とした
// 相対座標 [-halfView, halfView] の範囲であること。

const viewSize = 1000
const halfView = viewSize / 2
const rangeMin = -15
const rangeMax = 15
const rangeSpan = rangeMax - rangeMin

/** 複素平面座標 → svg_generator が期待する中心基準の相対座標 */
function toSvg(re: number, im: number): [number, number] {
    const x = ((re - rangeMin) / rangeSpan) * viewSize - halfView
    const y = -(((im - rangeMin) / rangeSpan) * viewSize - halfView)
    return [x, y]
}

/** svg_generator 中心基準の相対座標 → 複素平面座標 */
function fromSvg(sx: number, sy: number): [number, number] {
    const re = ((sx + halfView) / viewSize) * rangeSpan + rangeMin
    const im = ((-sy + halfView) / viewSize) * rangeSpan + rangeMin
    return [re, im]
}

function clamp(val: number, min: number, max: number): number {
    return Math.max(min, Math.min(max, val))
}

// ---- Main ----

document.addEventListener("DOMContentLoaded", () => {
    const svg = document.getElementById("zeta_svg") as unknown as SVGSVGElement
    const gridGroup = document.getElementById("grid_group")!
    const plotGroup = document.getElementById("plot_group")!
    const inputLabel = document.getElementById("input_label")!
    const outputLabel = document.getElementById("output_label")!

    setCenter(halfView, halfView)

    // Draw grid
    const gridColor = "#cccccc"
    const axisColor = "#888888"
    for (let v = rangeMin; v <= rangeMax; v++) {
        const isAxis = v === 0
        const color = isAxis ? axisColor : gridColor
        const width = isAxis ? "2" : "0.5"
        // vertical
        const [x1, y1] = toSvg(v, rangeMin)
        const [x2, y2] = toSvg(v, rangeMax)
        const vLine = createLine(x1, y1, x2, y2, color, width)
        gridGroup.appendChild(vLine)
        // horizontal
        const [x3, y3] = toSvg(rangeMin, v)
        const [x4, y4] = toSvg(rangeMax, v)
        const hLine = createLine(x3, y3, x4, y4, color, width)
        gridGroup.appendChild(hLine)

        // Axis labels (skip 0 to avoid clutter)
        if (v !== 0 && v % 2 === 0) {
            // real axis labels
            const [lx, ly] = toSvg(v, 0)
            const rLabel = createText(lx, ly + 14, `${v}`, "12", axisColor, "", "", "middle", "auto")
            gridGroup.appendChild(rLabel)
            // imaginary axis labels
            const [lx2, ly2] = toSvg(0, v)
            const iLabel = createText(lx2 + 4, ly2 - 4, `${v}i`, "12", axisColor, "", "", "start", "auto")
            gridGroup.appendChild(iLabel)
        }
    }

    // State
    let inputS: Complex = [2, 0]
    let dragging = false

    function render() {
        clearChildren(plotGroup)

        // Partial sums (p_1 .. p_16)
        const partials = zetaPartialSums(inputS, 32)
        // Draw lines connecting partial sums
        for (let i = 0; i < partials.length - 1; i++) {
            const p1 = partials[i]!
            const p2 = partials[i + 1]!
            const [x1, y1] = toSvg(p1[0], p1[1])
            const [x2, y2] = toSvg(p2[0], p2[1])
            const line = createLine(x1, y1, x2, y2, "#35A16B", "1")
            line.setAttribute("opacity", "0.6")
            plotGroup.appendChild(line)
        }
        // Draw partial sum dots
        for (const p of partials) {
            const [cx, cy] = toSvg(p[0], p[1])
            const dot = createCircle(cx, cy, 4, "#35A16B", "#1A5135", "0.5")
            plotGroup.appendChild(dot)
        }

        // Analytic continuation result (green, larger)
        const zetaVal = zetaAnalytic(inputS)
        const [zetaX, zetaY] = toSvg(zetaVal[0], zetaVal[1])
        const zetaDot = createCircle(zetaX, zetaY, 8, "#35A16B", "#1A5135", "1.5")
        plotGroup.appendChild(zetaDot)

        // Input dot (orange, draggable)
        const [inX, inY] = toSvg(inputS[0], inputS[1])
        const inputDot = createCircle(inX, inY, 8, "#E39D11", "#A06000", "1.5")
        inputDot.style.cursor = dragging ? "grabbing" : "grab"
        plotGroup.appendChild(inputDot)

        // Update labels
        const reStr = inputS[0].toFixed(3)
        const imStr = inputS[1].toFixed(3)
        inputLabel.textContent = `s = ${reStr} + ${imStr}i`

        const outReStr = zetaVal[0].toFixed(4)
        const outImStr = zetaVal[1].toFixed(4)
        outputLabel.textContent = `ζ(s) = ${outReStr} + ${outImStr}i`
    }

    // ドラッグ処理は SVG 要素全体で行い、render() による DOM 再構築で
    // PointerCapture が失われる問題を回避する
    svg.addEventListener("pointerdown", (e: PointerEvent) => {
        const rect = svg.getBoundingClientRect()
        const scaleX = viewSize / rect.width
        const scaleY = viewSize / rect.height
        const svgX = (e.clientX - rect.left) * scaleX - halfView
        const svgY = (e.clientY - rect.top) * scaleY - halfView
        const [inX, inY] = toSvg(inputS[0], inputS[1])
        const dx = svgX - inX
        const dy = svgY - inY
        if (dx * dx + dy * dy < 20 * 20) {
            dragging = true
            svg.setPointerCapture(e.pointerId)
            e.preventDefault()
        }
    })

    svg.addEventListener("pointermove", (e: PointerEvent) => {
        if (!dragging) return
        const rect = svg.getBoundingClientRect()
        const scaleX = viewSize / rect.width
        const scaleY = viewSize / rect.height
        const svgX = (e.clientX - rect.left) * scaleX - halfView
        const svgY = (e.clientY - rect.top) * scaleY - halfView
        const [re, im] = fromSvg(svgX, svgY)
        inputS = [
            clamp(re, rangeMin, rangeMax),
            clamp(im, rangeMin, rangeMax),
        ]
        render()
    })

    svg.addEventListener("pointerup", () => {
        dragging = false
        render()
    })

    svg.addEventListener("pointercancel", () => {
        dragging = false
        render()
    })

    render()
})
