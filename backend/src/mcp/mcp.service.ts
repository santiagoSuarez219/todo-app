import { Injectable } from '@nestjs/common';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { ActivitiesService } from '../activities/activities.service';
import { ActivityStatus } from '../common/enums/activity-status.enum';
import { ActivityMode } from '../common/enums/activity-mode.enum';
import { PaginationDto } from '../common/dto/pagination.dto';
import { ListActivitiesQueryDto } from '../activities/dto/list-activities-query.dto';
import { ActivitiesSummaryQueryDto } from '../activities/dto/activities-summary-query.dto';
import { Priority } from '../common/enums/priority.enum';
import { ProjectsService } from '../projects/projects.service';
import { ProjectStatus } from '../common/enums/project-status.enum';
import { ExpensesService } from '../finances/expenses.service';
import { IncomesService } from '../finances/incomes.service';
import { PurchasesService } from '../finances/purchases.service';
import { AccountsService } from '../finances/accounts.service';
import { CreditCardsService } from '../finances/credit-cards.service';
import { CdtsService } from '../finances/cdts.service';
import { BudgetsService } from '../finances/budgets.service';
import { DebtsService } from '../finances/debts.service';
import { SavingsService } from '../finances/savings.service';
import { SavingsGoalsService } from '../finances/savings-goals.service';
import { PurchaseStatus } from '../common/enums/purchase-status.enum';
import { DebtStatus } from '../common/enums/debt-status.enum';
import { SavingsGoalStatus } from '../common/enums/savings-goal-status.enum';

// ─── Shared schemas ──────────────────────────────────────────────────────────

const paginationSchema = {
  page: z
    .number()
    .int()
    .positive()
    .optional()
    .describe('Page number (default: 1)'),
  limit: z
    .number()
    .int()
    .positive()
    .max(100)
    .optional()
    .describe('Items per page, max 100 (default: 20)'),
};

// spec-036: valores de `mode` — enum `ActivityMode` (entidad/create/update).
const MODE_VALUES = ['autonomous', 'cowork_async', 'cowork'] as const;

const MODE_SEMANTICS =
  "Claude collaboration mode: 'autonomous' = Claude can do it alone (delegable); " +
  "'cowork_async' = Claude works on it asynchronously with the user's input/review; " +
  "'cowork' = worked on together, live. null/unset = no Claude involved (the user's own work).";

// spec-036: filtro `mode` de listado/summary/by-mode — enum + centinela 'none'
// (ListActivitiesQueryDto / ActivitiesSummaryQueryDto / MODE_NONE).
const modeFilterSchema = z
  .enum([...MODE_VALUES, 'none'])
  .describe(
    "Claude collaboration mode: 'autonomous' | 'cowork_async' | 'cowork', or " +
      "'none' = no Claude involved (mode IS NULL, the user's own work).",
  );

// spec-034: filtros compartidos por `list_activities` y
// `get_activities_by_project` — deben coincidir exactamente con
// `ListActivitiesQueryDto` (backend), nunca inventar parámetros.
const activityListFiltersSchema = {
  status: z
    .array(
      z.enum([
        'pending',
        'in_progress',
        'testing',
        'completed',
        'cancelled',
        'on_hold',
        'waiting',
      ]),
    )
    .optional()
    .describe(
      'Filter by one or more statuses (union). Omit to include all statuses.',
    ),
  mode: modeFilterSchema.optional(),
  dueFilter: z
    .enum(['overdue', 'no_date'])
    .optional()
    .describe(
      "'overdue': dueDate in the past and status != completed (same rule " +
        "as get_overdue_activities). 'no_date': dueDate is null.",
    ),
  includeTemplates: z
    .boolean()
    .optional()
    .describe(
      'Include recurring templates (isTemplate = true) in the results. ' +
        'Default: false — templates are excluded.',
    ),
  includeSubtasks: z
    .boolean()
    .optional()
    .describe(
      'Include subtasks (activities with a parent) as top-level rows in ' +
        'the results. Default: false — subtasks are excluded (fetch them ' +
        'via get_activity_subtasks or get_activity instead).',
    ),
};

// ─── Response helpers ────────────────────────────────────────────────────────

type ToolResult = {
  content: [{ type: 'text'; text: string }];
  isError?: boolean;
};

function ok(data: unknown): ToolResult {
  return { content: [{ type: 'text', text: JSON.stringify(data, null, 2) }] };
}

function err(error: unknown): ToolResult {
  const message = error instanceof Error ? error.message : String(error);
  // spec-039: los errores de servicio (400/404/409) llegan como resultado con
  // `isError: true`, igual que los fallos de validación Zod del SDK.
  return {
    content: [{ type: 'text', text: `Error: ${message}` }],
    isError: true,
  };
}

// ─── Service ─────────────────────────────────────────────────────────────────

@Injectable()
export class McpService {
  constructor(
    private readonly projectsService: ProjectsService,
    private readonly activitiesService: ActivitiesService,
    private readonly expensesService: ExpensesService,
    private readonly incomesService: IncomesService,
    private readonly purchasesService: PurchasesService,
    private readonly accountsService: AccountsService,
    private readonly creditCardsService: CreditCardsService,
    private readonly cdtsService: CdtsService,
    private readonly budgetsService: BudgetsService,
    private readonly debtsService: DebtsService,
    private readonly savingsService: SavingsService,
    private readonly savingsGoalsService: SavingsGoalsService,
  ) {}

  /**
   * Creates and returns a fully configured McpServer instance.
   * A new instance is created per request (stateless HTTP transport).
   */
  createServer(): McpServer {
    const server = new McpServer({ name: 'todo-api', version: '1.0.0' });
    this.registerProjectTools(server);
    this.registerActivityTools(server);
    this.registerExpenseTools(server);
    this.registerIncomeTools(server);
    this.registerPurchaseTools(server);
    this.registerAccountTools(server);
    this.registerCreditCardTools(server);
    this.registerCdtTools(server);
    this.registerBudgetTools(server);
    this.registerDebtTools(server);
    this.registerSavingsTools(server);
    return server;
  }

  // ─── Projects ─────────────────────────────────────────────────────────────

  private registerProjectTools(server: McpServer): void {
    server.tool(
      'list_projects',
      'List all projects, optionally filtered by status',
      {
        status: z
          .enum(['active', 'inactive', 'paused', 'completed'])
          .optional()
          .describe('Filter by project status'),
      },
      async ({ status }) => {
        try {
          const projects = await this.projectsService.findAll(
            status as ProjectStatus,
          );
          return ok(projects);
        } catch (e) {
          return err(e);
        }
      },
    );

    server.tool(
      'get_project',
      'Get a single project by its UUID',
      {
        id: z.string().uuid().describe('Project UUID'),
      },
      async ({ id }) => {
        try {
          return ok(await this.projectsService.findOne(id));
        } catch (e) {
          return err(e);
        }
      },
    );

    server.tool(
      'create_project',
      'Create a new project',
      {
        name: z.string().min(1).max(255).describe('Project name'),
        status: z
          .enum(['active', 'inactive', 'paused', 'completed'])
          .optional()
          .describe('Initial status (default: active)'),
        horizon: z
          .enum(['now', 'next', 'later', 'someday'])
          .optional()
          .describe(
            'Strategic time horizon (default: next) — independent of status',
          ),
        startDate: z
          .string()
          .describe('Start date in ISO 8601 format (e.g. 2026-04-13)'),
        endDate: z
          .string()
          .optional()
          .describe('End date in ISO 8601 format (optional)'),
      },
      async (dto) => {
        try {
          return ok(await this.projectsService.create(dto as any));
        } catch (e) {
          return err(e);
        }
      },
    );

    server.tool(
      'update_project',
      'Update an existing project',
      {
        id: z.string().uuid().describe('Project UUID'),
        name: z
          .string()
          .min(1)
          .max(255)
          .optional()
          .describe('New project name'),
        status: z
          .enum(['active', 'inactive', 'paused', 'completed'])
          .optional()
          .describe('New status'),
        horizon: z
          .enum(['now', 'next', 'later', 'someday'])
          .optional()
          .describe('New strategic time horizon — independent of status'),
        startDate: z.string().optional().describe('New start date (ISO 8601)'),
        endDate: z
          .string()
          .nullable()
          .optional()
          .describe('New end date (ISO 8601), null to clear'),
      },
      async ({ id, ...dto }) => {
        try {
          return ok(await this.projectsService.update(id, dto as any));
        } catch (e) {
          return err(e);
        }
      },
    );

    server.tool(
      'delete_project',
      'Delete a project by its UUID',
      {
        id: z.string().uuid().describe('Project UUID'),
      },
      async ({ id }) => {
        try {
          await this.projectsService.remove(id);
          return ok({ message: `Project ${id} deleted successfully` });
        } catch (e) {
          return err(e);
        }
      },
    );
  }

  // ─── Activities ───────────────────────────────────────────────────────────

  private registerActivityTools(server: McpServer): void {
    // ── CRUD ──────────────────────────────────────────────────────────────────

    server.tool(
      'list_activities',
      'List activities with pagination and optional filters. By default ' +
        'excludes recurring templates and subtasks — only top-level, ' +
        'non-template activities are returned unless includeTemplates or ' +
        'includeSubtasks is set. Use status to filter by one or more ' +
        'statuses, dueFilter for overdue/no-date activities and mode for ' +
        "the Claude collaboration mode ('none' = no Claude).",
      { ...paginationSchema, ...activityListFiltersSchema },
      async (query) => {
        try {
          return ok(
            await this.activitiesService.findAll(
              query as unknown as ListActivitiesQueryDto,
            ),
          );
        } catch (e) {
          return err(e);
        }
      },
    );

    server.tool(
      'get_activities_summary',
      'Get activity counts grouped by status, plus overdue and no-date ' +
        'counts, without fetching the rows. Also returns byMode: counts per ' +
        'collaboration mode with keys autonomous, cowork_async, cowork and none ' +
        '(none = no Claude, mode IS NULL); sum(byMode) = total. byMode is ' +
        'always complete. Excludes templates and ' +
        'subtasks by default (same defaults as list_activities). Use this ' +
        'instead of calling get_activities_by_status repeatedly to count ' +
        '— it returns the real total, not just what fits in one page.',
      {
        projectId: z
          .string()
          .uuid()
          .optional()
          .describe('Restrict the summary to a single project (UUID)'),
        mode: modeFilterSchema
          .optional()
          .describe(
            "Restrict all counts to one collaboration mode ('none' = no Claude). byMode stays complete.",
          ),
        includeTemplates: z
          .boolean()
          .optional()
          .describe(
            'Include recurring templates in the counts (default: false)',
          ),
        includeSubtasks: z
          .boolean()
          .optional()
          .describe('Include subtasks in the counts (default: false)'),
      },
      async (query) => {
        try {
          return ok(
            await this.activitiesService.getSummary(
              query as unknown as ActivitiesSummaryQueryDto,
            ),
          );
        } catch (e) {
          return err(e);
        }
      },
    );

    server.tool(
      'get_activity',
      'Get a single activity by UUID, including project, parent and subtasks',
      {
        id: z.string().uuid().describe('Activity UUID'),
      },
      async ({ id }) => {
        try {
          return ok(await this.activitiesService.findOne(id));
        } catch (e) {
          return err(e);
        }
      },
    );

    server.registerTool(
      'create_activity',
      {
        description:
          'Create a new activity or subtask, optionally with a due date',
        inputSchema: z
          .object({
            name: z.string().min(1).max(255).describe('Activity name'),
            projectId: z
              .string()
              .uuid()
              .optional()
              .describe('UUID of the associated project'),
            dueDate: z
              .string()
              .optional()
              .describe(
                'Deadline date (ISO 8601, e.g. 2026-04-13 or 2026-04-13T09:00:00Z)',
              ),
            priority: z
              .enum(['high', 'medium', 'low'])
              .optional()
              .describe('Priority level (default: medium)'),
            status: z
              .enum([
                'pending',
                'in_progress',
                'testing',
                'completed',
                'cancelled',
                'on_hold',
                'waiting',
              ])
              .optional()
              .describe(
                "Initial status (default: pending). 'testing' means the work is done but not yet verified — it sits between in_progress and completed. 'waiting' means blocked on a third party — set waitingFor/waitingSince. 'on_hold' means the user themself paused it — different from waiting, don't use interchangeably.",
              ),
            energy: z
              .enum(['high', 'medium', 'low'])
              .optional()
              .describe('Energy level required (default: medium)'),
            mode: z
              .enum(MODE_VALUES)
              .nullable()
              .optional()
              .describe(
                MODE_SEMANTICS + ' Not inherited by subtasks; set it on each.',
              ),
            parentId: z
              .string()
              .uuid()
              .optional()
              .describe('UUID of the parent activity (creates a subtask)'),
            scheduledFor: z
              .string()
              .optional()
              .describe(
                'Schedule this activity to appear in the Today view on this date (ISO 8601 date, e.g. 2026-04-14). Expires on its own the day after — no cleanup needed.',
              ),
            deferUntil: z
              .string()
              .optional()
              .describe(
                'Defer this activity: hidden from active views (today, tomorrow, this week, overdue, without-project) until this date (ISO 8601 date, e.g. 2026-04-20)',
              ),
            waitingFor: z
              .string()
              .optional()
              .describe(
                "Who/what this is blocked on — only meaningful when status is 'waiting'",
              ),
            waitingSince: z
              .string()
              .optional()
              .describe(
                "Date since when this has been waiting (ISO 8601) — only meaningful when status is 'waiting'. Defaults to today if omitted.",
              ),
            description: z.string().optional(),
          })
          .strict(),
      },
      async (dto) => {
        try {
          return ok(await this.activitiesService.create(dto as any));
        } catch (e) {
          return err(e);
        }
      },
    );

    server.tool(
      'update_activity',
      'Update an existing activity',
      {
        id: z.string().uuid().describe('Activity UUID'),
        name: z.string().min(1).max(255).optional(),
        projectId: z
          .string()
          .uuid()
          .nullable()
          .optional()
          .describe('Set null to detach from project'),
        dueDate: z.string().nullable().optional(),
        priority: z.enum(['high', 'medium', 'low']).optional(),
        status: z
          .enum([
            'pending',
            'in_progress',
            'testing',
            'completed',
            'cancelled',
            'on_hold',
            'waiting',
          ])
          .optional()
          .describe(
            "'testing' means the work is done but not yet verified — it sits between in_progress and completed. 'waiting' means blocked on a third party — set waitingFor/waitingSince. 'on_hold' means the user themself paused it — different from waiting, don't use interchangeably.",
          ),
        energy: z.enum(['high', 'medium', 'low']).optional(),
        mode: z
          .enum(MODE_VALUES)
          .nullable()
          .optional()
          .describe(
            MODE_SEMANTICS +
              ' Set null to clear. On a recurring template, editing mode overwrites mode on its future pending instances.',
          ),
        parentId: z
          .string()
          .uuid()
          .nullable()
          .optional()
          .describe('Set null to remove from parent'),
        scheduledFor: z
          .string()
          .nullable()
          .optional()
          .describe(
            'Reschedule for Today on this date, or clear (null) the scheduled date',
          ),
        deferUntil: z
          .string()
          .nullable()
          .optional()
          .describe('Set or clear (null) the defer date (ISO 8601 date)'),
        waitingFor: z
          .string()
          .nullable()
          .optional()
          .describe(
            "Who/what this is blocked on — only meaningful when status is 'waiting'. Set null to clear.",
          ),
        waitingSince: z
          .string()
          .nullable()
          .optional()
          .describe(
            "Date since when this has been waiting (ISO 8601) — only meaningful when status is 'waiting'. Set null to clear.",
          ),
        recurrenceFrequency: z
          .enum(['daily', 'weekly', 'biweekly', 'monthly', 'yearly'])
          .nullable()
          .optional()
          .describe(
            'Set to enable recurrence, null to turn this activity back into a non-template',
          ),
        recurrenceDays: z
          .array(z.number().int().min(0).max(6))
          .optional()
          .describe('Days of week (0=Sun … 6=Sat)'),
        recurrenceDayOfMonth: z.number().int().min(1).max(31).optional(),
        recurrenceEndDate: z.string().nullable().optional(),
        description: z.string().optional(),
      },
      async ({ id, ...dto }) => {
        try {
          return ok(await this.activitiesService.update(id, dto as any));
        } catch (e) {
          return err(e);
        }
      },
    );

    server.tool(
      'delete_activity',
      'Delete an activity by its UUID',
      {
        id: z.string().uuid().describe('Activity UUID'),
      },
      async ({ id }) => {
        try {
          await this.activitiesService.remove(id);
          return ok({ message: `Activity ${id} deleted successfully` });
        } catch (e) {
          return err(e);
        }
      },
    );

    // ── Specialized queries ───────────────────────────────────────────────────

    server.tool(
      'get_today_activities',
      'Get activities scheduled for today (by dueDate or scheduledFor = today). Excludes deferred activities (deferUntil in the future) — use get_deferred_activities to see those.',
      paginationSchema,
      async (pagination) => {
        try {
          return ok(
            await this.activitiesService.findToday(pagination as PaginationDto),
          );
        } catch (e) {
          return err(e);
        }
      },
    );

    server.tool(
      'get_tomorrow_activities',
      'Get activities scheduled for tomorrow (by dueDate). Excludes deferred activities (deferUntil still in the future as of today).',
      paginationSchema,
      async (pagination) => {
        try {
          return ok(
            await this.activitiesService.findTomorrow(
              pagination as PaginationDto,
            ),
          );
        } catch (e) {
          return err(e);
        }
      },
    );

    server.tool(
      'get_this_week_activities',
      'Get activities for the current week (Monday to Sunday, filtered by dueDate). Excludes deferred activities — even if deferUntil falls within this week, it does not show up until that day arrives.',
      paginationSchema,
      async (pagination) => {
        try {
          return ok(
            await this.activitiesService.findThisWeek(
              pagination as PaginationDto,
            ),
          );
        } catch (e) {
          return err(e);
        }
      },
    );

    server.tool(
      'get_overdue_activities',
      'Get overdue activities (dueDate is in the past and status is not completed). A deferred activity never shows up here, even if overdue — that is the point of deferring it.',
      paginationSchema,
      async (pagination) => {
        try {
          return ok(
            await this.activitiesService.findOverdue(
              pagination as PaginationDto,
            ),
          );
        } catch (e) {
          return err(e);
        }
      },
    );

    server.tool(
      'get_activities_by_month',
      "Get top-level, non-template activities visible on a month's schedule calendar grid (the target month plus Mon–Sun fill days from the surrounding weeks), located by dueDate or, if absent, instanceDate. Includes completed activities (unlike get_today_activities/get_this_week_activities/get_overdue_activities, which exclude them).",
      {
        year: z.number().int().min(2000).max(2100).describe('Year (e.g. 2026)'),
        month: z.number().int().min(1).max(12).describe('Month (1–12)'),
      },
      async ({ year, month }) => {
        try {
          return ok(await this.activitiesService.findByMonth({ year, month }));
        } catch (e) {
          return err(e);
        }
      },
    );

    server.tool(
      'get_activities_without_project',
      'Get all activities that are not associated with any project (Backlog). Excludes deferred activities (deferUntil in the future).',
      paginationSchema,
      async (pagination) => {
        try {
          return ok(
            await this.activitiesService.findWithoutProject(
              pagination as PaginationDto,
            ),
          );
        } catch (e) {
          return err(e);
        }
      },
    );

    server.tool(
      'get_deferred_activities',
      'Get activities currently hidden by deferUntil (deferUntil set and still in the future), ordered soonest-first. Use this to see what is deferred and when it will reappear — the same activities are invisible to get_today_activities, get_tomorrow_activities, get_this_week_activities, get_overdue_activities and get_activities_without_project until their deferUntil date arrives.',
      {
        projectId: z
          .string()
          .uuid()
          .optional()
          .describe('Optional project UUID to scope the results to'),
        ...paginationSchema,
      },
      async ({ projectId, ...pagination }) => {
        try {
          return ok(
            await this.activitiesService.findDeferred(
              pagination as PaginationDto,
              projectId,
            ),
          );
        } catch (e) {
          return err(e);
        }
      },
    );

    server.tool(
      'get_activities_by_project',
      'Get all activities belonging to a specific project, paginated. By ' +
        'default excludes recurring templates and subtasks (same defaults ' +
        'as list_activities) — set includeTemplates/includeSubtasks to ' +
        'change that.',
      {
        projectId: z.string().uuid().describe('Project UUID'),
        ...paginationSchema,
        ...activityListFiltersSchema,
      },
      async ({ projectId, ...query }) => {
        try {
          return ok(
            await this.activitiesService.findByProject(
              projectId,
              query as unknown as ListActivitiesQueryDto,
            ),
          );
        } catch (e) {
          return err(e);
        }
      },
    );

    server.tool(
      'get_activities_by_priority',
      'Get activities filtered by priority level (high, medium or low)',
      {
        priority: z.enum(['high', 'medium', 'low']).describe('Priority level'),
        ...paginationSchema,
      },
      async ({ priority, ...pagination }) => {
        try {
          return ok(
            await this.activitiesService.findByPriority(
              priority as Priority,
              pagination as PaginationDto,
            ),
          );
        } catch (e) {
          return err(e);
        }
      },
    );

    server.tool(
      'get_activities_by_mode',
      'Get activities by Claude collaboration mode: autonomous (Claude can do ' +
        'it alone), cowork_async, cowork, or none (= no Claude, the ' +
        "user's own work, mode IS NULL). Default exclusions: recurring " +
        'templates, deferred activities (deferUntil in the future) and ' +
        'completed/cancelled — only pending, in_progress, testing, waiting ' +
        'and on_hold are returned. Pass status (array) to replace that ' +
        'default list (e.g. ["completed"] to see finished work). Includes ' +
        'subtasks as rows (mode is not inherited, so a subtask can be ' +
        "delegable on its own). Use get_activities_by_mode('autonomous') to " +
        'answer "what can Claude do on its own?".',
      {
        mode: modeFilterSchema,
        status: z
          .array(
            z.enum([
              'pending',
              'in_progress',
              'testing',
              'completed',
              'cancelled',
              'on_hold',
              'waiting',
            ]),
          )
          .optional()
          .describe(
            'Replaces the default active-status list. Omit for pending, in_progress, testing, waiting, on_hold.',
          ),
        projectId: z
          .string()
          .uuid()
          .optional()
          .describe('Optional project UUID to scope the results to'),
        ...paginationSchema,
      },
      async ({ mode, status, projectId, ...pagination }) => {
        try {
          return ok(
            await this.activitiesService.findByMode(
              mode as ActivityMode | 'none',
              {
                ...(pagination as PaginationDto),
                status: status as ActivityStatus[] | undefined,
                projectId,
              },
            ),
          );
        } catch (e) {
          return err(e);
        }
      },
    );

    server.tool(
      'get_activities_by_status',
      'Get activities filtered by status',
      {
        status: z
          .enum([
            'pending',
            'in_progress',
            'testing',
            'completed',
            'cancelled',
            'on_hold',
            'waiting',
          ])
          .describe('Activity status'),
        ...paginationSchema,
      },
      async ({ status, ...pagination }) => {
        try {
          return ok(
            await this.activitiesService.findByStatus(
              status as ActivityStatus,
              pagination as PaginationDto,
            ),
          );
        } catch (e) {
          return err(e);
        }
      },
    );

    server.tool(
      'search_activities',
      'Search activities by name, description or project name (case-insensitive), optionally scoped to a project',
      {
        query: z.string().min(1).describe('Search term'),
        projectId: z
          .string()
          .uuid()
          .optional()
          .describe(
            'Optional project UUID to scope search to a specific project',
          ),
        ...paginationSchema,
      },
      async ({ query, projectId, ...pagination }) => {
        try {
          return ok(
            await this.activitiesService.search(
              query,
              pagination as PaginationDto,
              projectId,
            ),
          );
        } catch (e) {
          return err(e);
        }
      },
    );

    server.tool(
      'get_activity_subtasks',
      'Get all subtasks of a given activity',
      {
        id: z.string().uuid().describe('Parent activity UUID'),
        ...paginationSchema,
      },
      async ({ id, ...pagination }) => {
        try {
          return ok(
            await this.activitiesService.findSubtasks(
              id,
              pagination as PaginationDto,
            ),
          );
        } catch (e) {
          return err(e);
        }
      },
    );

    // ── Recurrence tools ───────────────────────────────────────────────────────

    server.registerTool(
      'create_recurring_activity',
      {
        description:
          'Create a recurring activity template that generates instances automatically (daily, weekly, biweekly, monthly or yearly)',
        inputSchema: z
          .object({
            name: z.string().min(1).max(255).describe('Activity name'),
            recurrenceFrequency: z
              .enum(['daily', 'weekly', 'biweekly', 'monthly', 'yearly'])
              .describe('How often the activity repeats'),
            recurrenceDays: z
              .array(z.number().int().min(0).max(6))
              .optional()
              .describe(
                'Days of week (0=Sun, 1=Mon … 6=Sat). Required for weekly/biweekly.',
              ),
            recurrenceDayOfMonth: z
              .number()
              .int()
              .min(1)
              .max(31)
              .optional()
              .describe('Day of month (1-31). Required for monthly frequency.'),
            recurrenceEndDate: z
              .string()
              .optional()
              .describe(
                'ISO 8601 date until which instances are generated (null = indefinite)',
              ),
            projectId: z
              .string()
              .uuid()
              .optional()
              .describe('UUID of the associated project'),
            dueDate: z
              .string()
              .optional()
              .describe(
                'Reference date/time for biweekly/yearly cycle calculations (ISO 8601)',
              ),
            priority: z.enum(['high', 'medium', 'low']).optional(),
            energy: z.enum(['high', 'medium', 'low']).optional(),
            mode: z
              .enum(MODE_VALUES)
              .nullable()
              .optional()
              .describe(
                MODE_SEMANTICS + ' Copied to every generated instance.',
              ),
            description: z.string().optional(),
          })
          .strict(),
      },
      async (dto) => {
        try {
          return ok(await this.activitiesService.create(dto as any));
        } catch (e) {
          return err(e);
        }
      },
    );

    server.tool(
      'get_activity_instances',
      'Get all generated instances of a recurring activity template',
      {
        templateId: z
          .string()
          .uuid()
          .describe('UUID of the recurring template activity'),
      },
      async ({ templateId }) => {
        try {
          return ok(
            await this.activitiesService.getInstancesByTemplate(templateId),
          );
        } catch (e) {
          return err(e);
        }
      },
    );

    server.tool(
      'cancel_future_instances',
      'Cancel all future pending instances of a recurring activity template',
      {
        templateId: z
          .string()
          .uuid()
          .describe('UUID of the recurring template activity'),
      },
      async ({ templateId }) => {
        try {
          await this.activitiesService.cancelFutureInstances(templateId);
          return ok({
            message: `Future instances of template ${templateId} cancelled`,
          });
        } catch (e) {
          return err(e);
        }
      },
    );
  }

  // ─── Expenses ─────────────────────────────────────────────────────────────

  private registerExpenseTools(server: McpServer): void {
    server.tool(
      'list_expenses',
      "List expenses with optional filtering by year, month, budget, credit card, planned/executed status, or description search, type, savingsMovement (aporte | retiro) or savingsGoalId (spec-039; the savings filters combine with the rest). year/month scope by the expense's budget when it has one — see get_monthly_expense_summary for the full rule. Each expense includes savingsMovement ('aporte' | 'retiro' | null) and savingsGoal ({id, name} | null).",
      {
        page: z
          .number()
          .int()
          .min(1)
          .default(1)
          .optional()
          .describe('Page number (default: 1)'),
        limit: z
          .number()
          .int()
          .min(1)
          .max(100)
          .default(20)
          .optional()
          .describe('Items per page, max 100 (default: 20)'),
        year: z
          .number()
          .int()
          .min(2000)
          .max(2100)
          .optional()
          .describe('Filter by year (2000-2100)'),
        month: z
          .number()
          .int()
          .min(1)
          .max(12)
          .optional()
          .describe('Filter by month (1-12)'),
        creditCardId: z
          .string()
          .uuid()
          .optional()
          .describe('Filter by credit card UUID'),
        budgetId: z
          .string()
          .uuid()
          .optional()
          .describe('Filter by budget UUID'),
        planned: z
          .boolean()
          .optional()
          .describe(
            'If true, only planned expenses not yet executed (amount IS NULL)',
          ),
        executed: z
          .boolean()
          .optional()
          .describe('If true, only executed expenses (amount IS NOT NULL)'),
        search: z
          .string()
          .optional()
          .describe('Search by expense description (case-insensitive)'),
        type: z
          .enum(['basico', 'lujo', 'ahorro', 'pago_deuda', 'trabajo'])
          .optional()
          .describe('Filter by expense type (spec-039)'),
        savingsMovement: z
          .enum(['aporte', 'retiro'])
          .optional()
          .describe(
            "Filter savings expenses by movement: 'aporte' (adds to savings) or 'retiro' (withdrawal from savings, excluded from monthly totals)",
          ),
        savingsGoalId: z
          .string()
          .uuid()
          .optional()
          .describe(
            'Filter by savings goal UUID (its contributions/withdrawals)',
          ),
      },
      async (params) => {
        try {
          return ok(await this.expensesService.findAll(params as any));
        } catch (e) {
          return err(e);
        }
      },
    );

    server.tool(
      'get_expense',
      'Get a single expense by its UUID, including its planned amount, executed amount/date, budget, credit card and debt linkage if any, plus savingsMovement (aporte | retiro | null) and savingsGoal ({id, name} | null)',
      { id: z.string().uuid().describe('Expense UUID') },
      async ({ id }) => {
        try {
          return ok(await this.expensesService.findOne(id));
        } catch (e) {
          return err(e);
        }
      },
    );

    server.registerTool(
      'create_expense',
      {
        description:
          'Create a new expense record. An expense has three possible states, derived from which fields are present (never persisted as a status column): planned (only plannedAmount), executed (only amount + date), or settled (both). Use plannedAmount + budgetId to add a planned expense to a budget; use amount + date to record something already spent. Every expense of type "ahorro" is a savings movement: "aporte" (default; adds to savings and counts as a monthly expense) or "retiro" (money taken out of savings; it does NOT add to the month totals). savingsGoalId links the movement to an ACTIVE savings goal (404 if it does not exist, 400 if it is not active or if type is not "ahorro"). Do NOT use this tool to create the contributions of a goal: create_savings_goal materializes them.',
        inputSchema: z
          .object({
            description: z
              .string()
              .min(1)
              .max(255)
              .describe('Expense description'),
            amount: z
              .number()
              .positive()
              .optional()
              .describe(
                'Monto real ya ejecutado en COP. Requiere `date` en la misma llamada.',
              ),
            date: z
              .string()
              .optional()
              .describe(
                'Fecha real de ejecución (YYYY-MM-DD). Requiere `amount` en la misma llamada.',
              ),
            plannedAmount: z
              .number()
              .positive()
              .optional()
              .describe('Monto planeado del presupuesto en COP.'),
            type: z
              .enum(['basico', 'lujo', 'ahorro', 'pago_deuda', 'trabajo'])
              .describe(
                'Expense type: basico, lujo, ahorro, pago_deuda or trabajo (gastos de la actividad profesional)',
              ),
            budgetId: z
              .string()
              .uuid()
              .optional()
              .describe(
                'Presupuesto al que pertenece. Si se omite y `date` cae en un mes con presupuesto existente, se asigna automáticamente; nunca se crea un presupuesto nuevo desde aquí.',
              ),
            creditCardId: z
              .string()
              .uuid()
              .optional()
              .describe('Tarjeta de crédito asociada al gasto.'),
            paymentDate: z
              .string()
              .date()
              .optional()
              .describe(
                'Fecha PLANEADA de pago (YYYY-MM-DD), opcional e independiente de `date` (fecha real de ejecución). Sirve para ordenar el plan del presupuesto.',
              ),
            savingsMovement: z
              .enum(['aporte', 'retiro'])
              .optional()
              .describe(
                "Solo con type 'ahorro'. 'aporte' (default si se omite) o 'retiro' (sale de ahorros, no suma a los totales del mes). 400 con otro type.",
              ),
            savingsGoalId: z
              .string()
              .uuid()
              .optional()
              .describe(
                "Meta de ahorro ACTIVA a la que se vincula el movimiento. Solo con type 'ahorro'.",
              ),
          })
          .strict()
          .refine(
            (data) =>
              data.plannedAmount != null ||
              (data.amount != null && data.date != null),
            {
              message:
                'Debe enviar al menos plannedAmount, o amount y date juntos. Un gasto nunca puede quedar sin ningún monto.',
            },
          )
          .refine((data) => (data.amount == null) === (data.date == null), {
            message:
              'amount y date deben enviarse juntos: un gasto ejecutado siempre tiene fecha, y viceversa.',
          }),
      },
      async (dto) => {
        try {
          return ok(await this.expensesService.create(dto as any));
        } catch (e) {
          return err(e);
        }
      },
    );

    server.registerTool(
      'update_expense',
      {
        description:
          'Update an existing expense. Send `amount` + `date` together to register the execution of a planned expense (moving it from planned to settled). Send `budgetId: null` explicitly to detach the expense from its budget. Savings (spec-039): `savingsGoalId: null` unlinks the expense from its goal; changing `type` away from "ahorro" clears savingsMovement and savingsGoal. A contribution materialized by a savings goal is locked: changing its type, savingsMovement, savingsGoalId or budgetId returns 400 (amounts, dates and plannedAmount can still be edited).',
        inputSchema: z
          .object({
            id: z.string().uuid().describe('Expense UUID'),
            description: z.string().min(1).max(255).optional(),
            amount: z
              .number()
              .positive()
              .optional()
              .describe('Requiere `date` en la misma llamada si se envía.'),
            date: z
              .string()
              .optional()
              .describe('Requiere `amount` en la misma llamada si se envía.'),
            plannedAmount: z.number().positive().optional(),
            type: z
              .enum(['basico', 'lujo', 'ahorro', 'pago_deuda', 'trabajo'])
              .optional(),
            budgetId: z
              .string()
              .uuid()
              .nullable()
              .optional()
              .describe(
                'Un budgetId explícito manda sobre la fecha una vez asignado. Enviar null para desvincular.',
              ),
            creditCardId: z.string().uuid().optional(),
            paymentDate: z
              .string()
              .date()
              .nullable()
              .optional()
              .describe(
                'Fecha PLANEADA de pago (YYYY-MM-DD), distinta de `date` (ejecución real). Enviar null para borrarla.',
              ),
            savingsMovement: z
              .enum(['aporte', 'retiro'])
              .optional()
              .describe(
                "'aporte' o 'retiro'. Solo para gastos 'ahorro'; bloqueado en aportes materializados de una meta (400).",
              ),
            savingsGoalId: z
              .string()
              .uuid()
              .nullable()
              .optional()
              .describe(
                'Meta activa a vincular. Enviar null para desvincular (el saldo pasa al fondo general). Bloqueado en aportes materializados (400).',
              ),
          })
          .strict()
          .refine(
            (data) => (data.amount === undefined) === (data.date === undefined),
            {
              message:
                'amount y date deben enviarse juntos al actualizar: ambos en la misma llamada, o ninguno.',
            },
          ),
      },
      async ({ id, ...dto }) => {
        try {
          return ok(await this.expensesService.update(id, dto as any));
        } catch (e) {
          return err(e);
        }
      },
    );

    server.tool(
      'delete_expense',
      'Delete an expense by its UUID',
      { id: z.string().uuid().describe('Expense UUID') },
      async ({ id }) => {
        try {
          await this.expensesService.remove(id);
          return ok({ message: `Expense ${id} deleted successfully` });
        } catch (e) {
          return err(e);
        }
      },
    );

    server.tool(
      'duplicate_expense',
      'Duplicate a single expense to another month, copying it as-is: plannedAmount, amount and date (if the source had them) are all carried over, with date and paymentDate (if present) shifted to the destination month (day clamped to last day if necessary). Copies savingsMovement but NOT savingsGoalId nor installmentNumber (spec-039). Asymmetric on purpose with duplicate_budget, which copies only the plan: this tool clones a fact, duplicate_budget plans a new month.',
      {
        expenseId: z.string().uuid().describe('Source expense UUID'),
        month: z
          .number()
          .int()
          .min(1)
          .max(12)
          .describe('Destination month (1-12)'),
        year: z.number().int().min(2020).describe('Destination year (>= 2020)'),
      },
      async ({ expenseId, month, year }) => {
        try {
          return ok(
            await this.expensesService.duplicate(expenseId, { month, year }),
          );
        } catch (e) {
          return err(e);
        }
      },
    );
  }

  // ─── Incomes ──────────────────────────────────────────────────────────────

  private registerIncomeTools(server: McpServer): void {
    server.tool(
      'list_incomes',
      'List all income records with optional pagination',
      paginationSchema,
      async (pagination) => {
        try {
          return ok(
            await this.incomesService.findAll(pagination as PaginationDto),
          );
        } catch (e) {
          return err(e);
        }
      },
    );

    server.tool(
      'get_income',
      'Get a single income record by its UUID',
      { id: z.string().uuid().describe('Income UUID') },
      async ({ id }) => {
        try {
          return ok(await this.incomesService.findOne(id));
        } catch (e) {
          return err(e);
        }
      },
    );

    server.tool(
      'create_income',
      'Create a new income record',
      {
        description: z.string().min(1).max(255).describe('Income description'),
        amount: z.number().positive().describe('Amount in COP'),
        date: z.string().describe('Date in ISO 8601 format (YYYY-MM-DD)'),
        type: z
          .enum(['sueldo', 'freelance', 'intereses', 'dividendos', 'otro'])
          .describe(
            'Income type: sueldo, freelance, intereses, dividendos or otro',
          ),
      },
      async (dto) => {
        try {
          return ok(await this.incomesService.create(dto as any));
        } catch (e) {
          return err(e);
        }
      },
    );

    server.tool(
      'update_income',
      'Update an existing income record',
      {
        id: z.string().uuid().describe('Income UUID'),
        description: z.string().min(1).max(255).optional(),
        amount: z.number().positive().optional(),
        date: z.string().optional(),
        type: z
          .enum(['sueldo', 'freelance', 'intereses', 'dividendos', 'otro'])
          .optional(),
      },
      async ({ id, ...dto }) => {
        try {
          return ok(await this.incomesService.update(id, dto as any));
        } catch (e) {
          return err(e);
        }
      },
    );

    server.tool(
      'delete_income',
      'Delete an income record by its UUID',
      { id: z.string().uuid().describe('Income UUID') },
      async ({ id }) => {
        try {
          await this.incomesService.remove(id);
          return ok({ message: `Income ${id} deleted successfully` });
        } catch (e) {
          return err(e);
        }
      },
    );
  }

  // ─── Purchases ────────────────────────────────────────────────────────────

  private registerPurchaseTools(server: McpServer): void {
    server.tool(
      'list_purchases',
      'List wishlist purchases, optionally filtered by status',
      {
        status: z
          .enum(['pendiente', 'comprado', 'descartado'])
          .optional()
          .describe('Filter by purchase status'),
        ...paginationSchema,
      },
      async ({ status, ...pagination }) => {
        try {
          return ok(
            await this.purchasesService.findAll(
              pagination as PaginationDto,
              status as PurchaseStatus,
            ),
          );
        } catch (e) {
          return err(e);
        }
      },
    );

    server.tool(
      'get_purchase',
      'Get a single wishlist purchase by its UUID',
      { id: z.string().uuid().describe('Purchase UUID') },
      async ({ id }) => {
        try {
          return ok(await this.purchasesService.findOne(id));
        } catch (e) {
          return err(e);
        }
      },
    );

    server.tool(
      'create_purchase',
      'Add an item to the wishlist',
      {
        description: z.string().min(1).max(255).describe('Item description'),
        estimatedPrice: z
          .number()
          .positive()
          .optional()
          .describe('Estimated price in COP'),
        priority: z
          .enum(['alta', 'media', 'baja'])
          .optional()
          .describe('Priority (default: media)'),
        store: z
          .enum(['amazon', 'temu', 'mercadolibre', 'otra'])
          .optional()
          .describe('Store (default: otra)'),
        status: z
          .enum(['pendiente', 'comprado', 'descartado'])
          .optional()
          .describe('Status (default: pendiente)'),
        url: z.string().url().optional().describe('Product URL'),
        notes: z.string().optional().describe('Additional notes'),
      },
      async (dto) => {
        try {
          return ok(await this.purchasesService.create(dto as any));
        } catch (e) {
          return err(e);
        }
      },
    );

    server.tool(
      'update_purchase',
      'Update a wishlist purchase',
      {
        id: z.string().uuid().describe('Purchase UUID'),
        description: z.string().min(1).max(255).optional(),
        estimatedPrice: z.number().positive().nullable().optional(),
        priority: z.enum(['alta', 'media', 'baja']).optional(),
        store: z.enum(['amazon', 'temu', 'mercadolibre', 'otra']).optional(),
        status: z.enum(['pendiente', 'comprado', 'descartado']).optional(),
        url: z.string().url().nullable().optional(),
        notes: z.string().nullable().optional(),
      },
      async ({ id, ...dto }) => {
        try {
          return ok(await this.purchasesService.update(id, dto as any));
        } catch (e) {
          return err(e);
        }
      },
    );

    server.tool(
      'delete_purchase',
      'Delete a wishlist purchase by its UUID',
      { id: z.string().uuid().describe('Purchase UUID') },
      async ({ id }) => {
        try {
          await this.purchasesService.remove(id);
          return ok({ message: `Purchase ${id} deleted successfully` });
        } catch (e) {
          return err(e);
        }
      },
    );
  }

  // ─── Accounts ─────────────────────────────────────────────────────────────

  private registerAccountTools(server: McpServer): void {
    server.tool(
      'list_accounts',
      'List all bank/digital accounts with optional pagination',
      paginationSchema,
      async (pagination) => {
        try {
          return ok(
            await this.accountsService.findAll(pagination as PaginationDto),
          );
        } catch (e) {
          return err(e);
        }
      },
    );

    server.tool(
      'get_account',
      'Get a single account by its UUID',
      { id: z.string().uuid().describe('Account UUID') },
      async ({ id }) => {
        try {
          return ok(await this.accountsService.findOne(id));
        } catch (e) {
          return err(e);
        }
      },
    );

    server.tool(
      'create_account',
      'Create a new bank or digital account',
      {
        name: z.string().min(1).max(255).describe('Account name'),
        type: z
          .enum(['corriente', 'ahorros', 'digital'])
          .describe('Account type: corriente, ahorros or digital'),
        bank: z.string().min(1).max(255).describe('Bank or institution name'),
        currentBalance: z.number().describe('Current balance in COP'),
        interestRate: z
          .number()
          .min(0)
          .max(1)
          .optional()
          .describe('Annual interest rate as decimal (e.g. 0.0450 = 4.50%)'),
      },
      async (dto) => {
        try {
          return ok(await this.accountsService.create(dto as any));
        } catch (e) {
          return err(e);
        }
      },
    );

    server.tool(
      'update_account',
      'Update an existing account',
      {
        id: z.string().uuid().describe('Account UUID'),
        name: z.string().min(1).max(255).optional(),
        type: z.enum(['corriente', 'ahorros', 'digital']).optional(),
        bank: z.string().min(1).max(255).optional(),
        currentBalance: z.number().optional(),
        interestRate: z.number().min(0).max(1).nullable().optional(),
      },
      async ({ id, ...dto }) => {
        try {
          return ok(await this.accountsService.update(id, dto as any));
        } catch (e) {
          return err(e);
        }
      },
    );

    server.tool(
      'delete_account',
      'Delete an account by its UUID',
      { id: z.string().uuid().describe('Account UUID') },
      async ({ id }) => {
        try {
          await this.accountsService.remove(id);
          return ok({ message: `Account ${id} deleted successfully` });
        } catch (e) {
          return err(e);
        }
      },
    );
  }

  // ─── Credit Cards ─────────────────────────────────────────────────────────

  private registerCreditCardTools(server: McpServer): void {
    server.tool(
      'list_credit_cards',
      'List all credit cards with optional pagination',
      paginationSchema,
      async (pagination) => {
        try {
          return ok(
            await this.creditCardsService.findAll(pagination as PaginationDto),
          );
        } catch (e) {
          return err(e);
        }
      },
    );

    server.tool(
      'get_credit_card',
      'Get a single credit card by its UUID',
      { id: z.string().uuid().describe('Credit card UUID') },
      async ({ id }) => {
        try {
          return ok(await this.creditCardsService.findOne(id));
        } catch (e) {
          return err(e);
        }
      },
    );

    server.tool(
      'create_credit_card',
      'Add a new credit card',
      {
        name: z.string().min(1).max(255).describe('Card name or alias'),
        bank: z.string().min(1).max(255).describe('Issuing bank'),
        interestRate: z
          .number()
          .min(0)
          .max(1)
          .describe('Annual interest rate as decimal (e.g. 0.2800 = 28.00%)'),
        monthlyFee: z.number().min(0).describe('Monthly fee in COP'),
        totalLimit: z.number().positive().describe('Total credit limit in COP'),
        availableLimit: z
          .number()
          .min(0)
          .describe('Available credit limit in COP'),
      },
      async (dto) => {
        try {
          return ok(await this.creditCardsService.create(dto as any));
        } catch (e) {
          return err(e);
        }
      },
    );

    server.tool(
      'update_credit_card',
      'Update an existing credit card',
      {
        id: z.string().uuid().describe('Credit card UUID'),
        name: z.string().min(1).max(255).optional(),
        bank: z.string().min(1).max(255).optional(),
        interestRate: z.number().min(0).max(1).optional(),
        monthlyFee: z.number().min(0).optional(),
        totalLimit: z.number().positive().optional(),
        availableLimit: z.number().min(0).optional(),
      },
      async ({ id, ...dto }) => {
        try {
          return ok(await this.creditCardsService.update(id, dto as any));
        } catch (e) {
          return err(e);
        }
      },
    );

    server.tool(
      'delete_credit_card',
      'Delete a credit card by its UUID',
      { id: z.string().uuid().describe('Credit card UUID') },
      async ({ id }) => {
        try {
          await this.creditCardsService.remove(id);
          return ok({ message: `Credit card ${id} deleted successfully` });
        } catch (e) {
          return err(e);
        }
      },
    );
  }

  // ─── CDTs ─────────────────────────────────────────────────────────────────

  private registerCdtTools(server: McpServer): void {
    server.tool(
      'list_cdts',
      'List all CDTs (certificates of deposit) with optional pagination',
      paginationSchema,
      async (pagination) => {
        try {
          return ok(
            await this.cdtsService.findAll(pagination as PaginationDto),
          );
        } catch (e) {
          return err(e);
        }
      },
    );

    server.tool(
      'get_cdt',
      'Get a single CDT by its UUID',
      { id: z.string().uuid().describe('CDT UUID') },
      async ({ id }) => {
        try {
          return ok(await this.cdtsService.findOne(id));
        } catch (e) {
          return err(e);
        }
      },
    );

    server.tool(
      'get_active_cdts',
      'List all CDTs that have not yet matured (endDate >= today)',
      {},
      async () => {
        try {
          return ok(await this.cdtsService.findActive());
        } catch (e) {
          return err(e);
        }
      },
    );

    server.tool(
      'create_cdt',
      'Register a new CDT (certificate of deposit)',
      {
        bank: z.string().min(1).max(255).describe('Issuing bank'),
        investedAmount: z
          .number()
          .positive()
          .describe('Invested amount in COP'),
        interestRate: z
          .number()
          .min(0)
          .max(1)
          .describe('Annual interest rate as decimal (e.g. 0.1250 = 12.50%)'),
        startDate: z.string().describe('Start date (YYYY-MM-DD)'),
        endDate: z.string().describe('Maturity date (YYYY-MM-DD)'),
      },
      async (dto) => {
        try {
          return ok(await this.cdtsService.create(dto as any));
        } catch (e) {
          return err(e);
        }
      },
    );

    server.tool(
      'update_cdt',
      'Update an existing CDT',
      {
        id: z.string().uuid().describe('CDT UUID'),
        bank: z.string().min(1).max(255).optional(),
        investedAmount: z.number().positive().optional(),
        interestRate: z.number().min(0).max(1).optional(),
        startDate: z.string().optional(),
        endDate: z.string().optional(),
      },
      async ({ id, ...dto }) => {
        try {
          return ok(await this.cdtsService.update(id, dto as any));
        } catch (e) {
          return err(e);
        }
      },
    );

    server.tool(
      'delete_cdt',
      'Delete a CDT by its UUID',
      { id: z.string().uuid().describe('CDT UUID') },
      async ({ id }) => {
        try {
          await this.cdtsService.remove(id);
          return ok({ message: `CDT ${id} deleted successfully` });
        } catch (e) {
          return err(e);
        }
      },
    );
  }

  // ─── Budgets ──────────────────────────────────────────────────────────────

  private registerBudgetTools(server: McpServer): void {
    server.tool(
      'list_budgets',
      'List budgets, optionally filtered by year and/or month',
      {
        year: z
          .number()
          .int()
          .positive()
          .optional()
          .describe('Filter by year (e.g. 2025)'),
        month: z
          .number()
          .int()
          .min(1)
          .max(12)
          .optional()
          .describe('Filter by month (1–12)'),
        ...paginationSchema,
      },
      async ({ year, month, ...pagination }) => {
        try {
          return ok(
            await this.budgetsService.findAll(
              pagination as PaginationDto,
              year,
              month,
            ),
          );
        } catch (e) {
          return err(e);
        }
      },
    );

    server.tool(
      'get_budget',
      'Get a single budget by UUID, including its expenses (each with planned/executed amount and optional paymentDate = planned payment date, distinct from date = real execution), ordered as: first those with no effective date (planned expenses without paymentDate) by createdAt, then by paymentDate ?? date ascending, ties with planned before executed. Savings withdrawals (spec-039): plannedTotal, executedTotal, variance and byType EXCLUDE expenses with savingsMovement = "retiro" (byType.ahorro = contributions only), while `expenses` does contain the withdrawal rows; the response adds savingsWithdrawals {planned, executed, pending, count}. Also returns previousBudget/nextBudget ({id,name,month,year} or null) for chronological navigation, totalIncome, plannedTotal, executedTotal, variance and byType (breakdown per ExpenseType with planned/executed/variance/plannedPct/executedPct)',
      { id: z.string().uuid().describe('Budget UUID') },
      async ({ id }) => {
        try {
          return ok(await this.budgetsService.findOne(id));
        } catch (e) {
          return err(e);
        }
      },
    );

    server.registerTool(
      'create_budget',
      {
        description:
          "Create a new monthly budget. It always starts empty — there is no way to attach items on creation anymore. Add planned expenses afterwards with create_expense, passing plannedAmount and this budget's id as budgetId.",
        inputSchema: z
          .object({
            name: z.string().min(1).max(255).describe('Budget name'),
            month: z.number().int().min(1).max(12).describe('Month (1–12)'),
            year: z.number().int().min(2020).describe('Year (>= 2020)'),
          })
          .strict(),
      },
      async (dto) => {
        try {
          return ok(await this.budgetsService.create(dto as any));
        } catch (e) {
          return err(e);
        }
      },
    );

    server.tool(
      'update_budget',
      'Update budget name, month or year',
      {
        id: z.string().uuid().describe('Budget UUID'),
        name: z.string().min(1).max(255).optional(),
        month: z.number().int().min(1).max(12).optional(),
        year: z.number().int().min(2020).optional(),
      },
      async ({ id, ...dto }) => {
        try {
          return ok(await this.budgetsService.update(id, dto as any));
        } catch (e) {
          return err(e);
        }
      },
    );

    server.tool(
      'delete_budget',
      'Delete a budget by UUID. Cascades to ALL its expenses, including already executed ones — this destroys real spending history, not just the plan. It also removes the savings-goal contributions of that month (executed ones included), which lowers the balance of the goal (spec-039). The result reports executedExpensesRemoved (count) and executedTotalRemoved (sum) so the caller can warn before/after acting on it.',
      { id: z.string().uuid().describe('Budget UUID') },
      async ({ id }) => {
        try {
          return ok(await this.budgetsService.remove(id));
        } catch (e) {
          return err(e);
        }
      },
    );

    server.tool(
      'get_monthly_expense_summary',
      'Get the consolidated monthly summary for year/month: totalIncome, plannedTotal (SUM plannedAmount), executedTotal (SUM amount), variance (planned − executed), pendingPlannedTotal (planned expenses not yet executed), unplannedTotal (executed expenses with no plan), byType breakdown and cardTotals per credit card. budgetId is null if no budget exists for that month. There is no combined/double-counted total: planned and executed are always reported separately. Savings withdrawals (spec-039): totals and byType EXCLUDE expenses with savingsMovement = "retiro" (byType.ahorro = contributions only); the response adds savingsWithdrawals {planned, executed, pending, count}; cardTotals DO include withdrawals paid with a credit card.',
      {
        year: z.number().int().min(2000).max(2100).describe('Year (e.g. 2026)'),
        month: z.number().int().min(1).max(12).describe('Month (1–12)'),
      },
      async ({ year, month }) => {
        try {
          return ok(await this.budgetsService.getMonthlySummary(year, month));
        } catch (e) {
          return err(e);
        }
      },
    );

    server.tool(
      'duplicate_budget',
      'Duplicate a budget to another month/year, copying only the plan: expenses are recreated with their plannedAmount, but amount and date are left null in the destination even if the source had them executed; paymentDate (planned payment date) is carried over, shifted to the destination month with the day clamped to the last day if necessary. Incomes are copied as-is with dates shifted. Debt installment expenses and savings-goal contributions are never duplicated here — they materialize on their own from the debt/goal; other "ahorro" expenses keep their savingsMovement (spec-039). Returns plannedExpensesCopied and incomesCopied (not itemsCopied/expensesCopied). Asymmetric on purpose with duplicate_expense, which clones a single expense including its execution.',
      {
        sourceBudgetId: z
          .string()
          .uuid()
          .describe('UUID of the source budget to duplicate from'),
        month: z
          .number()
          .int()
          .min(1)
          .max(12)
          .describe('Destination month (1–12)'),
        year: z.number().int().min(2020).describe('Destination year (>= 2020)'),
        name: z
          .string()
          .max(255)
          .optional()
          .describe(
            'Optional name for the duplicated budget; if omitted, uses the source name',
          ),
      },
      async ({ sourceBudgetId, ...dto }) => {
        try {
          return ok(
            await this.budgetsService.duplicate(sourceBudgetId, dto as any),
          );
        } catch (e) {
          return err(e);
        }
      },
    );
  }

  // ─── Debts ────────────────────────────────────────────────────────────────

  private registerDebtTools(server: McpServer): void {
    server.tool(
      'list_debts',
      'Lista las deudas registradas. Cada ítem incluye startMonth/startYear (mes de inicio del calendario de cuotas), paidInstallments y remainingValue derivados automáticamente del calendario (no requieren pago manual), y nextInstallment (la próxima cuota pendiente, o null si ya está pagada). Usa status para filtrar por activa o pagada.',
      {
        status: z
          .enum(['activa', 'pagada'])
          .optional()
          .describe('Filtrar por estado: activa o pagada'),
      },
      async ({ status }) => {
        try {
          return ok(
            await this.debtsService.findAll(status as DebtStatus | undefined),
          );
        } catch (e) {
          return err(e);
        }
      },
    );

    server.tool(
      'create_debt',
      'Crea una nueva deuda a cuotas. productValue es el valor total del producto; installmentValue es el valor de cada cuota mensual; totalInstallments es el número de cuotas; initialPayment es la cuota inicial opcional. startMonth/startYear indican el mes de la primera cuota (por defecto, el mes siguiente al actual). IMPORTANTE: esta herramienta crea automáticamente un gasto planeado (tipo pago_deuda) por cada cuota, uno en cada mes del plazo, y crea el presupuesto del mes si no existe — no uses create_expense para las cuotas de esta deuda, ya quedan materializadas.',
      {
        description: z
          .string()
          .min(1)
          .max(255)
          .describe('Descripción de la deuda (ej. "Nevera Samsung")'),
        productValue: z
          .number()
          .positive()
          .describe('Valor total del producto en COP'),
        installmentValue: z
          .number()
          .positive()
          .describe('Valor de cada cuota en COP'),
        totalInstallments: z
          .number()
          .int()
          .min(1)
          .describe('Número total de cuotas'),
        initialPayment: z
          .number()
          .positive()
          .optional()
          .describe('Cuota inicial en COP (opcional)'),
        startMonth: z
          .number()
          .int()
          .min(1)
          .max(12)
          .describe('Mes (1-12) de la primera cuota'),
        startYear: z
          .number()
          .int()
          .min(2000)
          .describe('Año de la primera cuota'),
      },
      async (dto) => {
        try {
          return ok(await this.debtsService.create(dto as any));
        } catch (e) {
          return err(e);
        }
      },
    );

    server.tool(
      'pay_debt_full',
      'Paga una deuda por completo: elimina los ítems de cuota de los meses futuros (los ya vencidos, incluido el del mes en curso, se conservan), registra el saldo restante como un gasto de tipo pago_deuda en el mes en curso, y marca la deuda como pagada. Falla si la deuda ya estaba pagada o no tiene saldo pendiente.',
      {
        debtId: z.string().uuid().describe('UUID de la deuda'),
      },
      async ({ debtId }) => {
        try {
          return ok(await this.debtsService.payOff(debtId));
        } catch (e) {
          return err(e);
        }
      },
    );
  }

  // ─── Savings (spec-039) ───────────────────────────────────────────────────

  private registerSavingsTools(server: McpServer): void {
    server.tool(
      'get_savings_summary',
      'Resumen de ahorros: fund {initialBalance, initialBalanceDate, balance, projectedBalance} (fondo general, sin meta), earmarkedBalance / earmarkedProjectedBalance (apartado en metas activas), totalBalance = fund.balance + earmarkedBalance, projectedTotalBalance y activeGoalsCount. Los retiros restan del saldo; los aportes sin ejecutar solo cuentan en los saldos proyectados.',
      {},
      async () => {
        try {
          return ok(await this.savingsService.getSummary());
        } catch (e) {
          return err(e);
        }
      },
    );

    server.registerTool(
      'update_savings_fund',
      {
        description:
          'Actualiza el saldo inicial del fondo general de ahorros (initialBalance en COP, >= 0) y/o su fecha (initialBalanceDate YYYY-MM-DD; null la borra). Envía al menos un campo. Devuelve el fondo {initialBalance, initialBalanceDate, balance, projectedBalance}.',
        inputSchema: z
          .object({
            initialBalance: z
              .number()
              .min(0)
              .optional()
              .describe('Saldo inicial del fondo en COP (>= 0)'),
            initialBalanceDate: z
              .string()
              .date()
              .nullable()
              .optional()
              .describe('Fecha del saldo inicial (YYYY-MM-DD); null la borra'),
          })
          .strict()
          .refine(
            (data) =>
              data.initialBalance !== undefined ||
              data.initialBalanceDate !== undefined,
            { message: 'Debe enviar al menos un campo para actualizar.' },
          ),
      },
      async (dto) => {
        try {
          return ok(await this.savingsService.updateFund(dto as any));
        } catch (e) {
          return err(e);
        }
      },
    );

    server.tool(
      'list_savings_goals',
      'Lista las metas de ahorro, opcionalmente filtradas por status (activa | completada | cancelada). Cada meta incluye derivados: contributedAmount, withdrawnAmount, balance, projectedBalance, progressPct, contributionsExecuted / contributionsTotal, nextContribution e isFullyFunded.',
      {
        status: z
          .enum(['activa', 'completada', 'cancelada'])
          .optional()
          .describe('Filtrar por estado de la meta'),
      },
      async ({ status }) => {
        try {
          return ok(
            await this.savingsGoalsService.findAll(
              status as SavingsGoalStatus | undefined,
            ),
          );
        } catch (e) {
          return err(e);
        }
      },
    );

    server.tool(
      'get_savings_goal',
      'Detalle de una meta de ahorro por UUID: derivados (balance, progressPct, nextContribution…), movements (aportes y retiros, cada uno con su presupuesto) y purchase {id, description, status} | null (deseo vinculado).',
      { id: z.string().uuid().describe('Savings goal UUID') },
      async ({ id }) => {
        try {
          return ok(await this.savingsGoalsService.findOne(id));
        } catch (e) {
          return err(e);
        }
      },
    );

    server.registerTool(
      'create_savings_goal',
      {
        description:
          'Crea una meta de ahorro. IMPORTANTE: materializa automáticamente totalMonths aportes planeados ("Aporte k/N — <nombre>", tipo ahorro, movimiento aporte, sumando exactamente targetAmount), uno por mes desde startMonth/startYear, y crea los presupuestos del mes que falten — NO uses create_expense para los aportes. purchaseId (opcional) vincula un deseo `pendiente` (404 si no existe, 400 si no está pendiente, 409 si ya tiene meta activa). name y targetAmount son obligatorios.',
        inputSchema: z
          .object({
            name: z.string().min(1).max(255).describe('Nombre de la meta'),
            targetAmount: z
              .number()
              .positive()
              .describe('Monto objetivo en COP'),
            totalMonths: z
              .number()
              .int()
              .min(1)
              .max(120)
              .describe('Número de meses (aportes) del calendario'),
            startMonth: z
              .number()
              .int()
              .min(1)
              .max(12)
              .describe('Mes (1-12) del primer aporte'),
            startYear: z
              .number()
              .int()
              .min(2000)
              .describe('Año del primer aporte'),
            purchaseId: z
              .string()
              .uuid()
              .optional()
              .describe('Deseo (purchase) pendiente al que se vincula la meta'),
            notes: z.string().optional().describe('Notas de la meta'),
          })
          .strict(),
      },
      async (dto) => {
        try {
          return ok(await this.savingsGoalsService.create(dto as any));
        } catch (e) {
          return err(e);
        }
      },
    );

    server.registerTool(
      'update_savings_goal',
      {
        description:
          'Actualiza una meta de ahorro ACTIVA (name, targetAmount, totalMonths, startMonth, startYear, notes; null borra las notas). Si cambia el calendario o el monto, solo se redistribuyen los aportes futuros no ejecutados; los ya ejecutados y vencidos no se tocan. Cambiar name actualiza la descripción de todos los aportes. 400 si no quedan meses futuros o la meta no está activa y se toca el calendario. No permite cambiar purchaseId ni status (usa purchase_savings_goal / cancel_savings_goal).',
        inputSchema: z
          .object({
            id: z.string().uuid().describe('Savings goal UUID'),
            name: z.string().min(1).max(255).optional(),
            targetAmount: z.number().positive().optional(),
            totalMonths: z.number().int().min(1).max(120).optional(),
            startMonth: z.number().int().min(1).max(12).optional(),
            startYear: z.number().int().min(2000).optional(),
            notes: z.string().nullable().optional(),
          })
          .strict(),
      },
      async ({ id, ...dto }) => {
        try {
          return ok(await this.savingsGoalsService.update(id, dto as any));
        } catch (e) {
          return err(e);
        }
      },
    );

    server.registerTool(
      'purchase_savings_goal',
      {
        description:
          'Registra la compra de una meta ACTIVA con el monto real: crea un retiro ejecutado vinculado a la meta, elimina los aportes sin ejecutar del mes en curso en adelante, marca la meta como completada y pasa el deseo vinculado a `comprado`, todo en una transacción. Devuelve { goal, expenseId, contributionsRemoved, fundAdjustment } (el sobrante suma al fondo general, el faltante resta). Confirma con el usuario antes de ejecutarla: es difícil de revertir. 400 si la meta no está activa.',
        inputSchema: z
          .object({
            id: z.string().uuid().describe('Savings goal UUID'),
            amount: z
              .number()
              .positive()
              .describe('Monto real de la compra en COP'),
            date: z.string().date().describe('Fecha de la compra (YYYY-MM-DD)'),
            description: z
              .string()
              .min(1)
              .max(255)
              .optional()
              .describe('Descripción del retiro (default: nombre de la meta)'),
            creditCardId: z
              .string()
              .uuid()
              .optional()
              .describe('Tarjeta de crédito con la que se pagó, si aplica'),
          })
          .strict(),
      },
      async ({ id, ...dto }) => {
        try {
          return ok(await this.savingsGoalsService.purchase(id, dto as any));
        } catch (e) {
          return err(e);
        }
      },
    );

    server.tool(
      'cancel_savings_goal',
      'Cancela una meta de ahorro ACTIVA: elimina los aportes sin ejecutar del mes actual en adelante y su saldo ejecutado vuelve al fondo general (totalBalance no cambia). No modifica el deseo vinculado. Devuelve la meta con status "cancelada". Confirma con el usuario antes de ejecutarla. 400 si la meta no está activa. No existe herramienta para borrar metas (solo UI).',
      { id: z.string().uuid().describe('Savings goal UUID') },
      async ({ id }) => {
        try {
          return ok(await this.savingsGoalsService.cancel(id));
        } catch (e) {
          return err(e);
        }
      },
    );
  }
}
