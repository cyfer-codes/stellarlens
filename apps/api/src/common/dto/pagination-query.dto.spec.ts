import "reflect-metadata";
import { plainToInstance } from "class-transformer";
import { validate } from "class-validator";
import { describe, expect, it } from "vitest";
import { FindEventsQueryDto } from "../../events/dto/find-events-query.dto";
import {
  AccountTransfersQueryDto,
  FindTransfersQueryDto,
} from "../../transfers/dto/find-transfers-query.dto";
import {
  DEFAULT_PAGE_LIMIT,
  MAX_PAGE_LIMIT,
  PaginationQueryDto,
} from "./pagination-query.dto";

describe.each([
  ["PaginationQueryDto", PaginationQueryDto],
  ["FindEventsQueryDto", FindEventsQueryDto],
  ["FindTransfersQueryDto", FindTransfersQueryDto],
  ["AccountTransfersQueryDto", AccountTransfersQueryDto],
] as const)("%s shared pagination bounds", (_name, Dto) => {
  it("defaults limit to 20 and leaves cursor undefined", async () => {
    const instance = plainToInstance(Dto, {});
    expect(instance.limit).toBe(DEFAULT_PAGE_LIMIT);
    expect(instance.cursor).toBeUndefined();
    expect(await validate(instance)).toHaveLength(0);
  });

  it("accepts valid cursor and limit at boundary values", async () => {
    const minValid = plainToInstance(Dto, { cursor: "1", limit: "1" });
    expect(minValid.cursor).toBe(1);
    expect(minValid.limit).toBe(1);
    expect(await validate(minValid)).toHaveLength(0);

    const maxValid = plainToInstance(Dto, {
      cursor: "42",
      limit: String(MAX_PAGE_LIMIT),
    });
    expect(maxValid.limit).toBe(MAX_PAGE_LIMIT);
    expect(await validate(maxValid)).toHaveLength(0);
  });

  it("rejects limit below 1 or above 100", async () => {
    const tooSmall = await validate(plainToInstance(Dto, { limit: "0" }));
    expect(tooSmall.some((e) => e.property === "limit")).toBe(true);

    const tooLarge = await validate(
      plainToInstance(Dto, { limit: String(MAX_PAGE_LIMIT + 1) })
    );
    expect(tooLarge.some((e) => e.property === "limit")).toBe(true);
  });

  it("rejects cursor below 1 or non-integer values", async () => {
    const zeroCursor = await validate(plainToInstance(Dto, { cursor: "0" }));
    expect(zeroCursor.some((e) => e.property === "cursor")).toBe(true);

    const floatLimit = await validate(plainToInstance(Dto, { limit: "10.5" }));
    expect(floatLimit.some((e) => e.property === "limit")).toBe(true);
  });
});
