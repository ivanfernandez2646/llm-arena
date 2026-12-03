import { Button } from './Button';
import { Icon } from './Icon';

export function ConnectionLostNotice({ onReconnect }: { onReconnect: () => void }) {
  return (
    <div
      role="status"
      className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-warning/40 bg-warning/10 p-3 text-sm"
    >
      <p className="flex items-center gap-2 text-warning">
        <Icon name="wifi-off" className="size-4" />
        Live stream lost. The benchmark keeps running on the server.
      </p>
      <Button variant="secondary" size="sm" onClick={onReconnect}>
        Reconnect
      </Button>
    </div>
  );
}
