import { SshKeysRepository } from "@/modules/database/repositories/ssh-keys.repository";
import { Injectable } from "@nestjs/common";
import ssh2 from "ssh2";

export interface IssuedSshKey {
  privateKey: string;
  publicKey: string;
  setAt: number;
}

/** SFTP login keys, an account with one can't use a password there */
@Injectable()
export class SshKeyService {
  constructor(private readonly repo: SshKeysRepository) {}

  /** A new pair, the private half is returned once and not kept */
  issue(userId: string): IssuedSshKey {
    const pair = ssh2.utils.generateKeyPairSync("ed25519", {
      comment: "kubek-sftp",
    });
    const setAt = Date.now();
    this.repo.set({ userId, publicKey: pair.public, createdAt: setAt });
    return { privateKey: pair.private, publicKey: pair.public, setAt };
  }

  find(userId: string): { publicKey: string; setAt: number } | null {
    const record = this.repo.findByUserId(userId);
    return record
      ? { publicKey: record.publicKey, setAt: record.createdAt }
      : null;
  }

  remove(userId: string): void {
    this.repo.delete(userId);
  }
}
