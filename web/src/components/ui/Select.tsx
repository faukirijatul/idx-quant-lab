import * as Select from '@radix-ui/react-select'
import { CheckIcon, ChevronDownIcon } from 'lucide-react'

interface SelectOption {
  value: string
  label: string
}

const RadixSelect = ({
  options,
  value,
  onChange,
  placeholder = 'Pilih...',
  disabled = false,
}: {
  options: SelectOption[]
  value?: string
  onChange: (v: string) => void
  placeholder?: string
  disabled?: boolean
}) => (
    <Select.Root value={value} onValueChange={onChange} disabled={disabled}>
    <Select.Trigger className={`bg-canvas border-line flex min-w-[90px] cursor-pointer items-center justify-between gap-2 rounded-lg border px-3 py-1.5 text-sm outline-none hover:border-brand/50 ${disabled ? 'opacity-50 cursor-not-allowed' : 'hover:border-brand/50'}`}>
      <Select.Value placeholder={placeholder} />
      <Select.Icon>
        <ChevronDownIcon className="text-muted h-4 w-4" />
      </Select.Icon>
    </Select.Trigger>
    <Select.Portal>
      <Select.Content className="bg-surface border-line z-50 min-w-[100px] overflow-hidden rounded-xl border shadow-card">
        <Select.Viewport className="p-1">
          {options.map((o) => (
            <Select.Item
              key={o.value}
              value={o.value}
              disabled={disabled}
              className="relative flex cursor-pointer select-none items-center rounded-lg px-3 py-1.5 text-sm outline-none data-[highlighted]:bg-brand-soft data-[disabled]:opacity-50"
            >
              <Select.ItemText>{o.label}</Select.ItemText>
              <Select.ItemIndicator className="absolute right-2">
                <CheckIcon className="text-brand h-4 w-4" />
              </Select.ItemIndicator>
            </Select.Item>
          ))}
        </Select.Viewport>
      </Select.Content>
    </Select.Portal>
  </Select.Root>
)

export default RadixSelect
