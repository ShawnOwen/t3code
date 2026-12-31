import { T, useGT } from "gt-react";
import { BotIcon } from "lucide-react";

import {
  type ThreadAgentFilter,
  threadAgentFilterKey,
  type ThreadAgentMainShell,
} from "../../threadAgents";
import {
  Menu,
  MenuGroup,
  MenuGroupLabel,
  MenuItem,
  MenuPopup,
  MenuRadioGroup,
  MenuRadioItem,
  MenuSeparator,
  MenuTrigger,
} from "../ui/menu";
import { SidebarHeaderIconButton } from "./SidebarThreadHeader";

export function SidebarAgentFilter({
  filter,
  agents,
  onFilterChange,
  onNewAgent,
}: {
  filter: ThreadAgentFilter;
  agents: ReadonlyArray<ThreadAgentMainShell>;
  onFilterChange: (filter: ThreadAgentFilter) => void;
  onNewAgent: () => void;
}) {
  const gt = useGT();
  const chosen = agents.find(
    (main) => threadAgentFilterKey(main.environmentId, main.agent.id) === filter,
  );
  return (
    <Menu>
      <MenuTrigger
        render={
          <SidebarHeaderIconButton
            label={
              chosen
                ? gt("Agent: {name}", { name: chosen.agent.name })
                : filter === "agents"
                  ? gt("Agents (only agents shown)")
                  : filter === "tasks"
                    ? gt("Agents (tasks shown)")
                    : filter === "durable"
                      ? gt("Agents (running durable agents shown)")
                      : filter === "none"
                        ? gt("Agents (agents hidden)")
                        : gt("Agents")
            }
            isActive={filter !== "all"}
          />
        }
      >
        <BotIcon className="size-4" />
      </MenuTrigger>
      <MenuPopup align="end" className="max-w-72">
        <MenuRadioGroup
          value={filter}
          onValueChange={(value) => onFilterChange(value as ThreadAgentFilter)}
        >
          <MenuRadioItem closeOnClick value="all">
            <T>All threads</T>
          </MenuRadioItem>
          <MenuRadioItem closeOnClick value="agents">
            <T>Agents only</T>
          </MenuRadioItem>
          <MenuRadioItem closeOnClick value="tasks">
            <T>Tasks</T>
          </MenuRadioItem>
          <MenuRadioItem closeOnClick value="durable">
            <T>Durable (running)</T>
          </MenuRadioItem>
          <MenuRadioItem closeOnClick value="none">
            <T>Hide agents</T>
          </MenuRadioItem>
          {agents.length > 0 ? (
            <>
              <MenuSeparator />
              <MenuGroup>
                <MenuGroupLabel>
                  <T>Threads of one agent</T>
                </MenuGroupLabel>
                {agents.map((main) => (
                  <MenuRadioItem
                    key={`${main.environmentId}:${main.id}`}
                    closeOnClick
                    value={threadAgentFilterKey(main.environmentId, main.agent.id)}
                  >
                    <span className="block truncate">{main.agent.name}</span>
                  </MenuRadioItem>
                ))}
              </MenuGroup>
            </>
          ) : null}
        </MenuRadioGroup>
        <MenuSeparator />
        <MenuItem onClick={onNewAgent}>
          <BotIcon />
          <T>New agent…</T>
        </MenuItem>
      </MenuPopup>
    </Menu>
  );
}
