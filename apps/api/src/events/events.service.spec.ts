import { NotFoundException } from "@nestjs/common";
import { Test, TestingModule } from "@nestjs/testing";
import { PgDialect } from "drizzle-orm/pg-core";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../contracts/contracts.service", () => ({
  ContractsService: class ContractsService {},
}));
import { ContractsService } from "../contracts/contracts.service";
import { DATABASE } from "../database/database.module";
import { FindEventsQueryDto } from "./dto/find-events-query.dto";
import { EventsService } from "./events.service";

const pgDialect = new PgDialect();

function compileSql(expr: unknown): { sql: string; params: unknown[] } {
  return pgDialect.sqlToQuery(expr as Parameters<PgDialect["sqlToQuery"]>[0]);
}

function makeQuery(overrides: Partial<FindEventsQueryDto> = {}): FindEventsQueryDto {
  return Object.assign(new FindEventsQueryDto(), overrides);
}

function makeEventRow(id: number, contractId = 1) {
  return {
    id,
    contractId,
    ledger: 1000 + id,
    txHash: `tx_${id}`,
    topic: "transfer",
    decodedData: { decoded: { topic: ["transfer", "GFROM", "GTO"] } },
    ledgerClosedAt: new Date("2026-06-01T00:00:00.000Z"),
    createdAt: new Date("2026-06-01T00:00:01.000Z"),
  };
}

describe("EventsService.findByContract", () => {
  let service: EventsService;
  let capturedWhere: unknown;
  let capturedOrderBy: unknown;
  let capturedLimit: number | undefined;

  const mockLimit = vi.fn();
  const mockOrderBy = vi.fn((expr: unknown) => {
    capturedOrderBy = expr;
    return { limit: mockLimit };
  });
  const mockWhere = vi.fn((expr: unknown) => {
    capturedWhere = expr;
    return { orderBy: mockOrderBy };
  });
  const mockFrom = vi.fn(() => ({ where: mockWhere }));
  const mockSelect = vi.fn(() => ({ from: mockFrom }));
  const mockDb = { select: mockSelect };

  const mockContractsService = {
    findOne: vi.fn(),
  };

  beforeEach(async () => {
    vi.clearAllMocks();
    capturedWhere = undefined;
    capturedOrderBy = undefined;
    capturedLimit = undefined;

    mockContractsService.findOne.mockResolvedValue({ id: 1, address: "CAAA" });
    mockLimit.mockImplementation((n: number) => {
      capturedLimit = n;
      return Promise.resolve([]);
    });

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        EventsService,
        { provide: DATABASE, useValue: mockDb },
        { provide: ContractsService, useValue: mockContractsService },
      ],
    }).compile();

    service = module.get<EventsService>(EventsService);
  });

  it("delegates contract existence check to ContractsService.findOne and propagates NotFoundException", async () => {
    mockContractsService.findOne.mockRejectedValueOnce(
      new NotFoundException("Contract #999 not found")
    );

    await expect(service.findByContract(999, makeQuery())).rejects.toThrow(
      NotFoundException
    );
    expect(mockContractsService.findOne).toHaveBeenCalledWith(999);
    expect(mockSelect).not.toHaveBeenCalled();
  });

  it("builds a cursor-only query (ascending uses gt, descending uses lt)", async () => {
    await service.findByContract(7, makeQuery({ cursor: 42, limit: 10, order: "asc" }));

    const ascSql = compileSql(capturedWhere);
    expect(ascSql.sql).toContain('"events"."contract_id" = $1');
    expect(ascSql.sql).toContain('"events"."id" > $2');
    expect(ascSql.params).toEqual([7, 42]);
    expect(compileSql(capturedOrderBy).sql).toContain("asc");
    expect(capturedLimit).toBe(11);

    await service.findByContract(7, makeQuery({ cursor: 42, limit: 10, order: "desc" }));

    const descSql = compileSql(capturedWhere);
    expect(descSql.sql).toContain('"events"."id" < $2');
    expect(descSql.params).toEqual([7, 42]);
    expect(compileSql(capturedOrderBy).sql).toContain("desc");
  });

  it("builds a date-range-only query with from and to bounds", async () => {
    const from = "2026-01-01T00:00:00.000Z";
    const to = "2026-01-31T23:59:59.999Z";

    await service.findByContract(3, makeQuery({ from, to }));

    const compiled = compileSql(capturedWhere);
    expect(compiled.sql).toContain('"events"."contract_id" = $1');
    expect(compiled.sql).toContain('"events"."ledger_closed_at" >= $2');
    expect(compiled.sql).toContain('"events"."ledger_closed_at" <= $3');
    expect(compiled.params).toEqual([3, from, to]);
  });

  it("builds a topic-only query with JSONB containment", async () => {
    await service.findByContract(5, makeQuery({ topic: "transfer" }));

    const compiled = compileSql(capturedWhere);
    expect(compiled.sql).toContain('"events"."contract_id" = $1');
    expect(compiled.sql).toContain("@>");
    expect(compiled.params).toEqual([5, JSON.stringify(["transfer"])]);
  });

  it("combines cursor, date range, topic, positional topic0..topic3, and topics filters", async () => {
    const from = "2026-02-01T00:00:00.000Z";
    const to = "2026-02-28T23:59:59.000Z";

    await service.findByContract(
      11,
      makeQuery({
        cursor: 100,
        from,
        to,
        topic: "transfer",
        topic0: "transfer",
        topic1: "GFROM",
        topics: ["transfer", "mint"],
        limit: 25,
      })
    );

    const compiled = compileSql(capturedWhere);
    expect(compiled.sql).toContain('"events"."contract_id" = $1');
    expect(compiled.sql).toContain('"events"."id" > $2');
    expect(compiled.sql).toContain('"events"."ledger_closed_at" >= $3');
    expect(compiled.sql).toContain('"events"."ledger_closed_at" <= $4');
    expect(compiled.sql).toContain("@>");
    expect(compiled.sql).toContain("->>");
    expect(compiled.sql).toContain("?|");
    expect(compiled.params).toEqual([
      11,
      100,
      from,
      to,
      JSON.stringify(["transfer"]),
      0,
      "transfer",
      1,
      "GFROM",
      "transfer",
      "mint",
    ]);
    expect(capturedLimit).toBe(26);
  });

  it("returns nextCursor=null when query yields exactly limit rows (no extra row)", async () => {
    const rows = [makeEventRow(10), makeEventRow(11), makeEventRow(12)];
    mockLimit.mockResolvedValueOnce(rows);

    const res = await service.findByContract(1, makeQuery({ limit: 3 }));

    expect(res.data).toHaveLength(3);
    expect(res.data.map((r) => r.id)).toEqual([10, 11, 12]);
    expect(res.nextCursor).toBeNull();
  });

  it("slices to limit and returns nextCursor when query yields limit + 1 rows", async () => {
    const rows = [
      makeEventRow(10),
      makeEventRow(11),
      makeEventRow(12),
      makeEventRow(13),
    ];
    mockLimit.mockResolvedValueOnce(rows);

    const res = await service.findByContract(1, makeQuery({ limit: 3 }));

    expect(res.data).toHaveLength(3);
    expect(res.data.map((r) => r.id)).toEqual([10, 11, 12]);
    expect(res.nextCursor).toBe(12);
  });
});
