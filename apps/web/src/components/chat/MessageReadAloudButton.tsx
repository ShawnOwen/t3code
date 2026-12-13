import { useGT } from "gt-react";
import { SquareIcon, Volume2Icon } from "lucide-react";
import { hasMacChatShortcuts, readAloudShortcut } from "../../chatShortcuts";
import { use, useSyncExternalStore } from "react";
import {
  type ReadAloudFailure,
  hasThreadSpeech,
  isReadingMessage,
  subscribeToMessageReadAloud,
  supportsMessageReadAloud,
  toggleMessageReadAloud,
} from "../../speech/messageReadAloud";
import { Button } from "../ui/button";
import { toastManager } from "../ui/toast";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { TimelineRowCtx } from "./timelineRowContext";

const notReading = () => false;

export function useReadAloudFailure() {
  const gt = useGT();
  return (failure: ReadAloudFailure) => {
    toastManager.add({
      type: "error",
      title:
        failure === "no-text"
          ? gt("This message has no text to read aloud.")
          : failure === "no-voice"
            ? gt("No on-device speech voice is available.")
            : gt("Could not read the message aloud."),
    });
  };
}

export function MessageReadAloudButton({ messageId, text }: { messageId: string; text: string }) {
  const { routeThreadKey } = use(TimelineRowCtx);
  const gt = useGT();
  const onFailure = useReadAloudFailure();
  const reading = useSyncExternalStore(
    subscribeToMessageReadAloud,
    () => isReadingMessage(routeThreadKey, messageId),
    notReading,
  );
  if (!text.trim() || !supportsMessageReadAloud()) return null;

  const label = reading ? gt("Stop reading aloud") : gt("Read aloud");
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            data-chat-message-action="read"
            aria-label={label}
            type="button"
            size="xs"
            variant={reading ? "ghost" : "ghost-muted"}
            onClick={() => toggleMessageReadAloud(routeThreadKey, messageId, text, onFailure)}
          />
        }
      >
        {reading ? <SquareIcon className="size-3" /> : <Volume2Icon className="size-3" />}
      </TooltipTrigger>
      <TooltipPopup>
        {label}
        {hasMacChatShortcuts() && <PlaybackHint threadKey={routeThreadKey} />}
      </TooltipPopup>
    </Tooltip>
  );
}

// Only subscribe to thread-wide playback while the tooltip is open.
function PlaybackHint({ threadKey }: { threadKey: string }) {
  const gt = useGT();
  const active = useSyncExternalStore(
    subscribeToMessageReadAloud,
    () => hasThreadSpeech(threadKey),
    notReading,
  );
  return (
    <div className="text-xs">
      <div>{gt("Navigate messages")} (⇧↑ / ⇧↓)</div>
      <div>
        {gt("Read focused message")} {`(${readAloudShortcut.label})`}
      </div>
      {active ? gt("Pause or resume") : gt("Read latest reply")}
      {` (${readAloudShortcut.label})`}
    </div>
  );
}
