import Icon from './Icon.jsx';

const ICONS = { success: 'check', warning: 'alert', error: 'alert', info: 'mail' };

export default function Notice({ kind = 'info', children }) {
  return (
    <div className={`notice notice-${kind}`} role={kind === 'error' ? 'alert' : 'status'}>
      <Icon name={ICONS[kind]} />
      <div>{children}</div>
    </div>
  );
}
