import type { ComponentType } from 'react';
import { AccountPanel } from '../panels/Account';
import { AlertLogPanel, AlertsPanel } from '../panels/Alerts';
import { GuidePanel } from '../panels/Guide';
import { CycleFinderPanel } from '../panels/CycleFinder';
import { DataWindowPanel, ObjectTreePanel, RuleInspectorPanel, SymbolDetailsPanel } from '../panels/ChartInfo';
import { PortfolioPanel } from '../panels/Portfolio';
import { ScenarioPanel } from '../panels/Scenario';
import { MatrixPanel, ScreenerPanel, TesterPanel } from '../panels/Signals';
import { TdStatusPanel } from '../panels/TdStatus';
import { WatchlistPanel } from '../panels/Watchlist';
import { WindowTimelinePanel } from '../panels/WindowTimeline';
import { AnalystPanel } from '../panels/Analyst';
import { JournalPanel, ScriptEditorPanel } from '../panels/Workbench';

/** Panel id → component, shared by the desktop dock and the mobile shell (ids match PANEL_DEFS). */
export const PANELS: Record<string, ComponentType> = {
  watchlist: WatchlistPanel,
  details: SymbolDetailsPanel,
  alerts: AlertsPanel,
  tdstatus: TdStatusPanel,
  windows: WindowTimelinePanel,
  datawindow: DataWindowPanel,
  inspector: RuleInspectorPanel,
  objects: ObjectTreePanel,
  analyst: AnalystPanel,
  journal: JournalPanel,
  portfolio: PortfolioPanel,
  screener: ScreenerPanel,
  matrix: MatrixPanel,
  tester: TesterPanel,
  scenario: ScenarioPanel,
  cycles: CycleFinderPanel,
  script: ScriptEditorPanel,
  alertlog: AlertLogPanel,
  guide: GuidePanel,
  account: AccountPanel,
};
