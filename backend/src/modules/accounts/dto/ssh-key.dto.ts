import { ApiProperty } from "@nestjs/swagger";

export class SshKeyStatusDto {
  @ApiProperty({
    type: Number,
    nullable: true,
    description: "When the key was issued (ms), null while the password is used",
  })
  setAt!: number | null;
}

export class SshKeyIssuedDto {
  @ApiProperty({ description: "Private key, returned only here" })
  privateKey!: string;

  @ApiProperty()
  publicKey!: string;

  @ApiProperty()
  setAt!: number;
}
