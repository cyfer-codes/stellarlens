import { ApiPropertyOptional } from "@nestjs/swagger";
import {
  IsIn,
  IsOptional,
  IsString,
  Matches,
  Validate,
  ValidationArguments,
  ValidatorConstraint,
  ValidatorConstraintInterface,
} from "class-validator";
import { PaginationQueryDto } from "../../common/dto/pagination-query.dto";

const INTEGER_DECIMAL_STRING = /^-?\d+$/;

@ValidatorConstraint({ name: "minAmountNotGreaterThanMaxAmount", async: false })
class MinAmountNotGreaterThanMaxAmountConstraint implements ValidatorConstraintInterface {
  validate(_value: unknown, args: ValidationArguments): boolean {
    const dto = args.object as FindTransfersQueryDto;
    if (dto.minAmount === undefined || dto.maxAmount === undefined) {
      return true;
    }
    if (!INTEGER_DECIMAL_STRING.test(dto.minAmount) || !INTEGER_DECIMAL_STRING.test(dto.maxAmount)) {
      // Let the per-field @Matches validators report format errors.
      return true;
    }
    return BigInt(dto.minAmount) <= BigInt(dto.maxAmount);
  }

  defaultMessage(): string {
    return "minAmount must not be greater than maxAmount";
  }
}

export class FindTransfersQueryDto extends PaginationQueryDto {

  @ApiPropertyOptional({
    description:
      "Minimum transfer amount (inclusive) as an integer decimal string in base units",
    example: "100000000000000000000",
    type: String,
  })
  @IsOptional()
  @IsString()
  @Matches(INTEGER_DECIMAL_STRING, {
    message: "minAmount must be an integer decimal string",
  })
  @Validate(MinAmountNotGreaterThanMaxAmountConstraint)
  minAmount?: string;

  @ApiPropertyOptional({
    description:
      "Maximum transfer amount (inclusive) as an integer decimal string in base units",
    example: "100000000000000000001",
    type: String,
  })
  @IsOptional()
  @IsString()
  @Matches(INTEGER_DECIMAL_STRING, {
    message: "maxAmount must be an integer decimal string",
  })
  @Validate(MinAmountNotGreaterThanMaxAmountConstraint)
  maxAmount?: string;

  @ApiPropertyOptional({
    description: "Filter transfers sent from this account",
    example: "GABCDEFGHIJKLMNOPQRSTUVWXYZ234567ABCDEFGHIJKLMNOPQRSTUVW",
  })
  @IsOptional()
  @IsString()
  from?: string;

  @ApiPropertyOptional({
    description: "Filter transfers sent to this account",
    example: "GABCDEFGHIJKLMNOPQRSTUVWXYZ234567ABCDEFGHIJKLMNOPQRSTUVW",
  })
  @IsOptional()
  @IsString()
  to?: string;

  @ApiPropertyOptional({
    description: "Filter transfers by asset code",
    example: "XLM",
  })
  @IsOptional()
  @IsString()
  asset?: string;
}

export type AccountTransfersDirection = "in" | "out" | "both";

export class AccountTransfersQueryDto extends PaginationQueryDto {
  @IsOptional()
  @IsIn(["in", "out", "both"])
  direction: AccountTransfersDirection = "both";

  @IsOptional()
  @IsIn(["asc", "desc"])
  order: "asc" | "desc" = "asc";
}