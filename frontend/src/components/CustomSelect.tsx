import {useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent} from 'react'
import {createPortal} from 'react-dom'
import {Check, ChevronDown} from 'lucide-react'
import './CustomSelect.css'

type Option = {value: string; label: string; disabled?: boolean}
type Props = {
  options: readonly Option[]
  value?: string
  defaultValue?: string
  onValueChange?: (value: string) => void
  name?: string
  required?: boolean
  disabled?: boolean
  editable?: boolean
  'aria-label'?: string
}

export const selectOptions = (values: readonly (string | number)[]): Option[] =>
  values.map(value => ({value: String(value), label: String(value)}))

const normalize = (value: string) => value.toLocaleLowerCase('es').normalize('NFD').replace(/\p{Diacritic}/gu, '')
const rowHeight = 44
const maxHeight = 288
const gap = 6
const gutter = 8
const exitDuration = 110

export default function CustomSelect({
  options, value, defaultValue, onValueChange, name, required, disabled, editable, 'aria-label': label,
}: Props) {
  const id = useId()
  const root = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement | HTMLInputElement>(null)
  const menu = useRef<HTMLDivElement>(null)
  const typeahead = useRef({text: '', time: 0})
  const [uncontrolled, setUncontrolled] = useState(defaultValue)
  const [open, setOpen] = useState(false)
  const [host, setHost] = useState<HTMLElement>(null)
  const [active, setActive] = useState<string>(null)
  const [query, setQuery] = useState<string>(null)
  const [invalid, setInvalid] = useState(false)

  const requested = value ?? uncontrolled
  const selected = options.find(option => option.value === requested) ?? (editable ? undefined : options.find(option => !option.disabled))
  const current = editable ? requested ?? '' : selected?.value ?? ''
  const visible = query === null ? options : options.filter(option => normalize(option.label).includes(normalize(query)))
  const navigable = visible.filter(option => !option.disabled)
  const highlighted = navigable.find(option => option.value === active) ?? navigable[0]
  const activeIndex = visible.indexOf(highlighted)
  const topLayer = typeof HTMLElement !== 'undefined' && typeof HTMLElement.prototype.showPopover === 'function'

  function show(option: Option = selected) {
    if (disabled) return
    const dialog = topLayer ? trigger.current?.closest<HTMLElement>('[role="dialog"]') : null
    setHost(dialog ?? document.body)
    setActive(option && !option.disabled ? option.value : null)
    setOpen(true)
  }

  function close() {
    setOpen(false)
    setQuery(null)
    typeahead.current = {text: '', time: 0}
  }

  function change(next: string) {
    setUncontrolled(next)
    setInvalid(false)
    if (next !== current) onValueChange?.(next)
  }

  function choose(option: Option) {
    if (!option || option.disabled) return
    change(option.value)
    close()
    trigger.current?.focus({preventScroll: true})
  }

  useEffect(() => {
    const form = root.current?.closest('form')
    function reset() {
      setUncontrolled(defaultValue)
      setInvalid(false)
      close()
    }
    form?.addEventListener('reset', reset)
    return () => form?.removeEventListener('reset', reset)
  }, [defaultValue])

  useEffect(() => {
    if (!host || open) return
    const timer = window.setTimeout(() => setHost(null), exitDuration)
    return () => clearTimeout(timer)
  }, [open, host])

  useEffect(() => {
    if (!open) return
    if (disabled) {
      close()
      return
    }
    function outside(event: PointerEvent) {
      const target = event.target as Node
      if (!root.current?.contains(target) && !menu.current?.contains(target)) close()
    }
    document.addEventListener('pointerdown', outside, true)
    return () => document.removeEventListener('pointerdown', outside, true)
  }, [open, disabled])

  useLayoutEffect(() => {
    if (!host || !menu.current || !trigger.current) return
    const popup = menu.current
    const anchor = trigger.current
    if (topLayer) popup.showPopover()

    function position() {
      const rect = anchor.getBoundingClientRect()
      const viewport = window.visualViewport
      const x = viewport?.offsetLeft ?? 0
      const y = viewport?.offsetTop ?? 0
      const width = viewport?.width ?? document.documentElement.clientWidth
      const height = viewport?.height ?? window.innerHeight
      const right = x + width - gutter
      const bottom = y + height - gutter
      const panelWidth = Math.min(Math.max(rect.width, 180), Math.max(0, width - gutter * 2))
      const left = Math.min(Math.max(rect.left, x + gutter), right - panelWidth)
      const above = Math.max(0, rect.top - y - gap - gutter)
      const below = Math.max(0, bottom - rect.bottom - gap)
      const desired = Math.min(maxHeight, popup.scrollHeight)
      const up = below < desired && above > below
      if (rect.bottom <= y || rect.top >= y + height || Math.max(above, below) < rowHeight) {
        close()
        return
      }
      popup.dataset.side = up ? 'top' : 'bottom'
      popup.style.left = left + 'px'
      popup.style.top = (up ? rect.top - gap : rect.bottom + gap) + 'px'
      popup.style.width = panelWidth + 'px'
      popup.style.maxHeight = Math.min(maxHeight, up ? above : below) + 'px'
    }

    position()
    const viewport = window.visualViewport
    const observer = new ResizeObserver(position)
    observer.observe(anchor)
    observer.observe(popup)
    window.addEventListener('resize', position)
    window.addEventListener('scroll', position, true)
    viewport?.addEventListener('resize', position)
    viewport?.addEventListener('scroll', position)
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', position)
      window.removeEventListener('scroll', position, true)
      viewport?.removeEventListener('resize', position)
      viewport?.removeEventListener('scroll', position)
      if (topLayer && popup.matches(':popover-open')) popup.hidePopover()
    }
  }, [host, topLayer])

  useLayoutEffect(() => {
    if (!open || !menu.current || activeIndex < 0) return
    const popup = menu.current
    const option = document.getElementById(id + '-option-' + activeIndex)
    if (!option) return
    const top = option.offsetTop
    const bottom = top + option.offsetHeight
    if (top < popup.scrollTop) popup.scrollTop = top
    else if (bottom > popup.scrollTop + popup.clientHeight) popup.scrollTop = bottom - popup.clientHeight
  }, [id, open, activeIndex])

  function handleKey(event: KeyboardEvent<HTMLButtonElement | HTMLInputElement>) {
    const {key} = event
    if (key === 'Escape' && open) {
      event.preventDefault()
      event.stopPropagation()
      close()
      return
    }
    if (key === 'Tab') {
      close()
      return
    }
    if (key === 'Enter' || (key === ' ' && !editable)) {
      if (editable && !open) return
      event.preventDefault()
      if (open) choose(highlighted)
      else show()
      return
    }
    const direction = key === 'ArrowDown' ? 1 : key === 'ArrowUp' ? -1 : 0
    const edge = !editable && (key === 'Home' || key === 'End')
    const page = open && (key === 'PageDown' || key === 'PageUp')
    if (direction || edge || page) {
      event.preventDefault()
      if (!navigable.length) {
        if (!open) show()
        return
      }
      const index = navigable.indexOf(highlighted)
      const step = direction || (key === 'PageDown' ? 5 : -5)
      const next = edge ? (key === 'Home' ? navigable[0] : navigable.at(-1)) :
        !open ? (selected && !selected.disabled ? selected : direction > 0 ? navigable[0] : navigable.at(-1)) :
        navigable[Math.max(0, Math.min(navigable.length - 1, index + step))]
      if (open) setActive(next?.value)
      else show(next)
      return
    }
    if (editable || key.length !== 1 || event.altKey || event.ctrlKey || event.metaKey || !navigable.length) return
    event.preventDefault()
    const now = Date.now()
    const previous = now - typeahead.current.time < 700 ? typeahead.current.text : ''
    const letter = normalize(key)
    const repeated = previous && [...previous].every(char => char === letter)
    const prefix = repeated ? letter : previous + letter
    typeahead.current = {text: previous + letter, time: now}
    const index = navigable.indexOf(open ? highlighted : selected)
    const start = index + (previous && !repeated ? 0 : 1)
    const found = navigable.slice(Math.max(start, 0)).concat(navigable.slice(0, Math.max(start, 0)))
      .find(option => normalize(option.label).startsWith(prefix))
    if (found) {
      if (open) setActive(found.value)
      else show(found)
    }
  }

  const accessibility = {
    role: 'combobox',
    'aria-label': label,
    'aria-expanded': open,
    'aria-haspopup': 'listbox' as const,
    'aria-controls': open ? id + '-list' : undefined,
    'aria-activedescendant': open && activeIndex >= 0 ? id + '-option-' + activeIndex : undefined,
    'aria-required': required || undefined,
    'aria-invalid': invalid || undefined,
    'aria-describedby': invalid ? id + '-error' : undefined,
    onKeyDown: handleKey,
    onBlur: close,
    disabled,
  }

  return <div className="forge-select" ref={root}>
    {editable ? <div className="forge-select-editable">
      <input {...accessibility} ref={node => {trigger.current = node}} name={name} required={required}
        value={current} autoComplete="off" aria-autocomplete="list" onClick={() => {if (!open) show()}}
        onChange={event => {
          change(event.target.value)
          setQuery(event.target.value)
          show()
          setActive(null)
        }}/>
      <button type="button" className="forge-select-toggle" tabIndex={-1} aria-hidden="true" disabled={disabled}
        onMouseDown={event => event.preventDefault()} onClick={() => {
          trigger.current?.focus({preventScroll: true})
          if (open) close()
          else show()
        }}><ChevronDown size={16} className={open ? 'flipped' : ''}/></button>
    </div> : <>
      <button {...accessibility} ref={node => {trigger.current = node}} type="button"
        className="forge-select-trigger" onClick={() => open ? close() : show()}>
        <span>{selected?.label ?? 'Sin opciones'}</span>
        <ChevronDown size={16} aria-hidden="true" className={open ? 'flipped' : ''}/>
      </button>
      {required ? <input className="forge-select-validation" name={name} value={current} required disabled={disabled}
        tabIndex={-1} aria-hidden="true" onChange={() => {}} onInvalid={event => {
          event.preventDefault()
          setInvalid(true)
          const field = event.currentTarget
          const firstInvalid = field.form?.querySelector('input:invalid, textarea:invalid, select:invalid')
          if (!firstInvalid || firstInvalid === field) trigger.current?.focus()
        }}/> : name && <input type="hidden" name={name} value={current} disabled={disabled}/>}
      {invalid && <span className="forge-select-error" id={id + '-error'}>Selecciona una opción.</span>}
    </>}
    {host && createPortal(
      <div id={id + '-list'} ref={menu} className="forge-select-menu" role="listbox"
        aria-label={label || trigger.current?.labels?.[0]?.querySelector('span')?.textContent || 'Opciones'}
        aria-hidden={!open || undefined} inert={!open} popover={topLayer ? 'manual' : undefined}
        data-open={open} onMouseDown={event => event.preventDefault()}>
        {visible.map((option, index) => <div key={option.value} id={id + '-option-' + index} role="option"
          className="forge-select-option" aria-selected={option.value === current}
          aria-disabled={option.disabled || undefined} data-active={index === activeIndex}
          onClick={() => choose(option)}>
          <span>{option.label}</span>
          {option.value === current && <Check size={16} aria-hidden="true"/>}
        </div>)}
        {!visible.length && <div className="forge-select-empty">Sin opciones</div>}
      </div>, host)}
  </div>
}
