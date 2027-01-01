import { Icon } from './Icon';
import type { Theme } from '../shared/defaults';
export type { Theme };

export function ThemePicker({theme,choose}:{theme:Theme;choose:(value:Theme)=>void}) {
  return <div className="picker glass" role="group" aria-label="Theme">
    {(['light','dark','system'] as const).map(value=>
      <button key={value} data-theme={value} title={value[0]!.toUpperCase()+value.slice(1)} aria-label={value[0]!.toUpperCase()+value.slice(1)} aria-pressed={theme===value}
        onClick={()=>choose(value)}>
        <Icon name={value==='light'?'sun':value==='dark'?'moon':'screen'}/>
        <span>{value.charAt(0).toUpperCase()+value.slice(1)}</span>
      </button>)}
  </div>;
}
