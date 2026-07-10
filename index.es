import React, { Component } from 'react'
import { Button, Callout, Switch } from '@blueprintjs/core'

export const windowMode = false

const { getStore, config } = window

// ---------------- 配置 ----------------
const CONFIG_PREFIX = 'plugin.sortieLock.'
const getConfig = (key, def) => config.get(CONFIG_PREFIX + key, def)
const setConfig = (key, value) => config.set(CONFIG_PREFIX + key, value)

// ---------------- 拦截规则 ----------------
// 明石 / 明石改（旗舰）；野崎及其改造形态（旗舰或二号舰）
const AKASHI_RE = /^明石(改.*)?$/
const NOZAKI_RE = /^野崎(改.*)?$/

// 应急修理要员 / 女神
const DAMECON_IDS = [42, 43]

// ---------------- 拦截区域（1200x720 游戏坐标系，按钮位置由截图实测） ----------------
// 「進撃」六边形按钮实测约 x 337-544, y 284-436（「撤退」从 x≈667 开始，不会被盖住）
const ADVANCE_REGION = { x: 322, y: 266, w: 240, h: 188 }
// 舰队选择画面「出撃開始!!」按钮实测约 x 782-1056, y 634-676（下方基航条从 y≈678 开始）
const SORTIE_REGION = { x: 776, y: 624, w: 288, h: 52 }

// ---------------- 游戏画面定位 ----------------
// 取 poi 主窗口里面积最大的 webview 作为游戏画面（poi 默认自动对齐时游戏铺满 webview）
const getGameRect = () => {
    let best = null
    document.querySelectorAll('webview').forEach((el) => {
        const r = el.getBoundingClientRect()
        if (r.width > 100 && r.height > 60
            && (!best || r.width * r.height > best.width * best.height)) best = r
    })
    return best
}

// ---------------- 覆盖在游戏画面上的拦截层 ----------------
class RegionBlocker {
    constructor(region, compact = false) {
        this.region = region
        this.compact = compact
        this.el = null
        this.timer = null
        this.contentKey = null
    }

    show({ title, lines = [], ignoreLabel, onIgnore }) {
        const key = JSON.stringify([title, lines, ignoreLabel])
        if (this.el && this.contentKey === key) return
        this.hide()
        this.contentKey = key

        const el = document.createElement('div')
        Object.assign(el.style, {
            position: 'fixed',
            zIndex: '10000',
            boxSizing: 'border-box',
            display: 'flex',
            flexDirection: this.compact ? 'row' : 'column',
            alignItems: 'center',
            justifyContent: 'center',
            textAlign: 'center',
            background: 'rgba(140, 18, 18, 0.85)',
            border: '2px solid rgba(255, 96, 96, 0.95)',
            borderRadius: '4px',
            color: '#fff',
            overflow: 'hidden',
            cursor: 'not-allowed',
            boxShadow: 'inset 0 0 14px rgba(255, 70, 70, 0.55)',
            lineHeight: '1.35',
            userSelect: 'none',
        })
        el.addEventListener('click', ev => ev.stopPropagation())

        this.titleEl = document.createElement('div')
        this.titleEl.textContent = title
        this.titleEl.title = [title, ...lines].join('\n')
        Object.assign(this.titleEl.style, {
            fontWeight: 'bold',
            whiteSpace: this.compact ? 'nowrap' : 'normal',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            padding: this.compact ? '0 4px' : '0 6px',
            flex: this.compact ? '1 1 auto' : 'none',
            minWidth: '0',
        })
        el.appendChild(this.titleEl)

        this.lineEls = lines.map((text) => {
            const lineEl = document.createElement('div')
            lineEl.textContent = text
            Object.assign(lineEl.style, {
                opacity: '0.92',
                padding: '0 6px',
                overflow: 'hidden',
            })
            el.appendChild(lineEl)
            return lineEl
        })

        this.btnEl = document.createElement('button')
        this.btnEl.textContent = ignoreLabel
        Object.assign(this.btnEl.style, {
            cursor: 'pointer',
            border: '1px solid rgba(255,255,255,0.75)',
            borderRadius: '3px',
            background: 'rgba(255,255,255,0.14)',
            color: '#fff',
            whiteSpace: 'nowrap',
            flex: 'none',
        })
        this.btnEl.addEventListener('mouseenter', () => {
            this.btnEl.style.background = 'rgba(255,255,255,0.32)'
        })
        this.btnEl.addEventListener('mouseleave', () => {
            this.btnEl.style.background = 'rgba(255,255,255,0.14)'
        })
        this.btnEl.addEventListener('click', (ev) => {
            ev.stopPropagation()
            onIgnore()
        })
        el.appendChild(this.btnEl)

        document.body.appendChild(el)
        this.el = el
        this.reposition()
        this.timer = setInterval(this.reposition, 300)
        window.addEventListener('resize', this.reposition)
    }

    // 跟随游戏画面缩放：webview 宽度 / 1200 即缩放比
    reposition = () => {
        if (!this.el) return
        const rect = getGameRect()
        if (!rect) {
            this.el.style.display = 'none'
            return
        }
        const scale = rect.width / 1200
        const { x, y, w, h } = this.region
        Object.assign(this.el.style, {
            display: 'flex',
            left: `${rect.left + x * scale}px`,
            top: `${rect.top + y * scale}px`,
            width: `${w * scale}px`,
            height: `${h * scale}px`,
        })
        const base = Math.max(9, (this.compact ? 12 : 14) * scale)
        this.titleEl.style.fontSize = `${base}px`
        this.lineEls.forEach((lineEl) => { lineEl.style.fontSize = `${Math.max(9, 11.5 * scale)}px` })
        Object.assign(this.btnEl.style, {
            fontSize: `${Math.max(9, 11.5 * scale)}px`,
            padding: this.compact ? `0 ${6 * scale}px` : `${3 * scale}px ${10 * scale}px`,
            margin: this.compact ? `0 ${4 * scale}px 0 0` : `${6 * scale}px 0 0 0`,
        })
    }

    hide() {
        if (this.timer) {
            clearInterval(this.timer)
            this.timer = null
        }
        window.removeEventListener('resize', this.reposition)
        if (this.el) {
            this.el.remove()
            this.el = null
        }
        this.contentKey = null
    }
}

// ---------------- 舰队状态读取 ----------------
const shipName = (ship) => {
    const $ships = getStore('const.$ships') || {}
    return ($ships[ship.api_ship_id] || {}).api_name || `ID:${ship.api_id}`
}

const hasDamecon = (ship) => {
    const equips = getStore('info.equips') || {}
    return [...(ship.api_slot || []), ship.api_slot_ex].some((id) => {
        if (!id || id <= 0) return false
        const item = equips[id]
        return item && DAMECON_IDS.includes(item.api_slotitem_id)
    })
}

const isTaiha = ship => ship && ship.api_nowhp > 0 && ship.api_nowhp * 4 <= ship.api_maxhp

// 出击中各舰队的大破舰名单（跳过已退避舰，可选跳过带损管舰）
const getTaihaShips = () => {
    const fleets = getStore('info.fleets') || []
    const ships = getStore('info.ships') || {}
    const sortieStatus = getStore('sortie.sortieStatus') || []
    const escaped = new Set(getStore('sortie.escapedPos') || [])
    const skipDamecon = getConfig('skipDamecon', false)

    const sortieFleets = []
    sortieStatus.forEach((on, i) => { if (on) sortieFleets.push(i) })
    const combined = sortieFleets.length > 1

    const result = []
    sortieFleets.forEach((fleetIndex, order) => {
        const fleet = fleets[fleetIndex]
        if (!fleet || !fleet.api_ship) return
        fleet.api_ship.forEach((rosterId, pos) => {
            if (rosterId <= 0) return
            const ship = ships[rosterId]
            if (!isTaiha(ship)) return
            if (escaped.has(combined ? order * 6 + pos : pos)) return
            if (skipDamecon && hasDamecon(ship)) return
            result.push(shipName(ship))
        })
    })
    return result
}

// 母港中各舰队的大破舰（跳过入渠中舰，可选跳过带损管舰）
// 出击界面上无法得知玩家将选哪支舰队，故检查全部舰队并按舰队标注
const getTaihaFleetReasons = () => {
    const fleets = getStore('info.fleets') || []
    const ships = getStore('info.ships') || {}
    const repairing = new Set((getStore('info.repairs') || [])
        .map(dock => dock.api_ship_id).filter(id => id > 0))
    const skipDamecon = getConfig('skipDamecon', false)

    const reasons = []
    fleets.forEach((fleet, i) => {
        if (!fleet || !fleet.api_ship) return
        const names = []
        fleet.api_ship.forEach((rosterId) => {
            if (rosterId <= 0) return
            const ship = ships[rosterId]
            if (!isTaiha(ship)) return
            if (repairing.has(rosterId)) return
            if (skipDamecon && hasDamecon(ship)) return
            names.push(shipName(ship))
        })
        if (names.length) reasons.push(`第${i + 1}舰队大破 ${names.join('、')}`)
    })
    return reasons
}

// 触犯出击拦截规则的舰队及原因
const getRiskyFleets = () => {
    const fleets = getStore('info.fleets') || []
    const ships = getStore('info.ships') || {}
    const nameAt = (fleet, pos) => {
        const rosterId = (fleet.api_ship || [])[pos]
        if (!rosterId || rosterId <= 0) return ''
        const ship = ships[rosterId]
        return ship ? shipName(ship) : ''
    }
    const reasons = []
    fleets.forEach((fleet, i) => {
        if (!fleet) return
        const flag = nameAt(fleet, 0)
        const second = nameAt(fleet, 1)
        if (AKASHI_RE.test(flag)) reasons.push(`第${i + 1}舰队旗舰 ${flag}`)
        if (NOZAKI_RE.test(flag)) reasons.push(`第${i + 1}舰队旗舰 ${flag}`)
        else if (NOZAKI_RE.test(second)) reasons.push(`第${i + 1}舰队2号位 ${second}`)
    })
    return reasons
}

// ---------------- 主逻辑 ----------------
class SortieLock {
    constructor() {
        this.advanceBlocker = new RegionBlocker(ADVANCE_REGION)
        this.sortieBlocker = new RegionBlocker(SORTIE_REGION, true)
        this.atSortieScreen = false // 在出击（海域选择～舰队选择）界面
        this.awaitingAdvance = false // 战斗结算后、进击/撤退选择前
        this.sortieIgnored = false
        this.advanceIgnored = false
        this.previewTimers = []
    }

    handleResponse = (e) => {
        const { path } = e.detail
        switch (path) {
            // 进入出击界面（海域选择）
            case '/kcsapi/api_get_member/mapinfo':
                this.atSortieScreen = true
                this.sortieIgnored = false
                this.evalSortie()
                break
            // 出击开始：撤下出击拦截层，重置进击状态
            case '/kcsapi/api_req_map/start':
                this.atSortieScreen = false
                this.awaitingAdvance = false
                this.advanceIgnored = false
                this.sortieBlocker.hide()
                this.advanceBlocker.hide()
                break
            // 战斗结算：接下来可能出现进击/撤退选择
            case '/kcsapi/api_req_sortie/battleresult':
            case '/kcsapi/api_req_combined_battle/battleresult':
                this.awaitingAdvance = true
                this.advanceIgnored = false
                this.evalAdvance()
                break
            // 结算后游戏会拉取最新舰队 HP，用它重新判定大破
            case '/kcsapi/api_get_member/ship_deck':
                if (this.awaitingAdvance) this.evalAdvance()
                break
            // 选择了进击：撤下拦截层，等下一场结算
            case '/kcsapi/api_req_map/next':
                this.awaitingAdvance = false
                this.advanceIgnored = false
                this.advanceBlocker.hide()
                break
            // 回母港：全部复位
            case '/kcsapi/api_port/port':
                this.atSortieScreen = false
                this.awaitingAdvance = false
                this.sortieIgnored = false
                this.advanceIgnored = false
                this.sortieBlocker.hide()
                this.advanceBlocker.hide()
                break
            default:
        }
    }

    evalSortie() {
        if (!this.atSortieScreen || this.sortieIgnored) {
            this.sortieBlocker.hide()
            return
        }
        const reasons = []
        if (getConfig('blockSortie', true)) reasons.push(...getRiskyFleets())
        if (getConfig('blockSortieTaiha', true)) reasons.push(...getTaihaFleetReasons())
        if (!reasons.length) {
            this.sortieBlocker.hide()
            return
        }
        this.sortieBlocker.show({
            title: `⛔ ${reasons.join('；')}`,
            ignoreLabel: '无视风险出击',
            onIgnore: () => {
                this.sortieIgnored = true
                this.sortieBlocker.hide()
            },
        })
    }

    evalAdvance() {
        if (!this.awaitingAdvance || this.advanceIgnored || !getConfig('blockAdvance', true)) {
            this.advanceBlocker.hide()
            return
        }
        const taiha = getTaihaShips()
        if (!taiha.length) {
            this.advanceBlocker.hide()
            return
        }
        this.advanceBlocker.show({
            title: '⛔ 舰队有大破舰！',
            lines: [taiha.join('、'), '已拦截「進撃」，请选「撤退」'],
            ignoreLabel: '无视风险，继续前进',
            onIgnore: () => {
                this.advanceIgnored = true
                this.advanceBlocker.hide()
            },
        })
    }

    // 设置面板开关变化后立即生效
    onConfigChange() {
        this.evalSortie()
        this.evalAdvance()
    }

    // 在游戏画面上预览拦截层位置（8 秒后自动消失）
    preview(kind) {
        const blocker = kind === 'sortie' ? this.sortieBlocker : this.advanceBlocker
        if (kind === 'sortie') {
            blocker.show({
                title: '⛔ 第1舰队旗舰 明石改（预览）',
                ignoreLabel: '无视风险出击',
                onIgnore: () => blocker.hide(),
            })
        } else {
            blocker.show({
                title: '⛔ 舰队有大破舰！（预览）',
                lines: ['时雨改三、山风改二丁', '已拦截「進撃」，请选「撤退」'],
                ignoreLabel: '无视风险，继续前进',
                onIgnore: () => blocker.hide(),
            })
        }
        this.previewTimers.push(setTimeout(() => blocker.hide(), 8000))
    }

    destroy() {
        this.previewTimers.forEach(clearTimeout)
        this.sortieBlocker.hide()
        this.advanceBlocker.hide()
    }
}

let lockInstance = null

export const pluginDidLoad = () => {
    if (lockInstance) return
    lockInstance = new SortieLock()
    window.addEventListener('game.response', lockInstance.handleResponse)
}

export const pluginWillUnload = () => {
    if (!lockInstance) return
    window.removeEventListener('game.response', lockInstance.handleResponse)
    lockInstance.destroy()
    lockInstance = null
}

// ---------------- 设置面板 ----------------
export const settingsClass = class SortieLockSettings extends Component {
    state = {
        blockAdvance: getConfig('blockAdvance', true),
        blockSortie: getConfig('blockSortie', true),
        blockSortieTaiha: getConfig('blockSortieTaiha', true),
        skipDamecon: getConfig('skipDamecon', false),
    }

    toggle = key => (e) => {
        const value = e.currentTarget.checked
        setConfig(key, value)
        this.setState({ [key]: value })
        if (lockInstance) lockInstance.onConfigChange()
    }

    preview = kind => () => {
        if (lockInstance) lockInstance.preview(kind)
    }

    render() {
        const { blockAdvance, blockSortie, blockSortieTaiha, skipDamecon } = this.state
        return (
            <div style={{ padding: '4px 0' }}>
                <Switch
                    checked={blockAdvance}
                    onChange={this.toggle('blockAdvance')}
                    label="大破进击拦截：舰队有大破舰时挡住「進撃」按钮"
                />
                <Switch
                    checked={blockSortieTaiha}
                    onChange={this.toggle('blockSortieTaiha')}
                    label="大破出击拦截：任一舰队有大破舰（入渠中除外）时挡住「出撃開始!!」按钮"
                />
                <Switch
                    checked={skipDamecon}
                    onChange={this.toggle('skipDamecon')}
                    disabled={!blockAdvance && !blockSortieTaiha}
                    style={{ marginLeft: 24 }}
                    label="装有应急修理要员/女神的大破舰不触发拦截"
                />
                <Switch
                    checked={blockSortie}
                    onChange={this.toggle('blockSortie')}
                    label="出击拦截：旗舰为明石（改），或旗舰/二号舰为野崎（改）时挡住「出撃開始!!」按钮"
                />
                <div style={{ display: 'flex', gap: 8, margin: '8px 0' }}>
                    <Button small onClick={this.preview('advance')}>预览进击拦截层</Button>
                    <Button small onClick={this.preview('sortie')}>预览出击拦截层</Button>
                </div>
                <Callout>
                    拦截层直接盖在游戏画面对应按钮上（不会挡住「撤退」），点击拦截层上的按钮即可无视风险继续。
                    按钮位置按 1200×720 画面比例实测标定，会随 poi 窗口大小自动缩放；
                    可用上方预览按钮检查位置是否与游戏按钮对齐。
                </Callout>
            </div>
        )
    }
}
