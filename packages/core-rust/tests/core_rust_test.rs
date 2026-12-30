use knolo_core_rust::{authority_envelope_root_v1, authority_keyring_root_v1, authority_session_root_v1, evaluate_knowledge_query_policy_v5, inspect_knowledge_image, inspect_knowledge_runtime_v5, inspect_knowledge_studio_management_v5, inspect_vqf_envelope, key_rotation_root_v1, mount_pack_from_bytes, migrate_v4_to_v5, mount_knowledge_image, query, query_knowledge_image_v5, sync_request_root_v1, sync_response_root_v1, sync_summary_root_v1, verify_knowledge_authority_envelope_v5, verify_knowledge_authority_envelope_with_keyring_root_v5, KnowledgeAuthorityEnvelopeV1, KnowledgeAuthorityKeyV1, KnowledgeAuthorityKeyringV1, KnowledgeKeyRotationRecordV1, KnowledgePolicyV1, QueryOptions};

fn build_test_pack_bytes() -> Vec<u8> {
    let meta = b"{\"version\":3,\"stats\":{\"docs\":2,\"blocks\":2,\"terms\":4,\"avgBlockLen\":2.5}}".to_vec();
    let lexicon = b"[[\"alpha\",1],[\"beta\",2],[\"gamma\",3],[\"delta\",4]]".to_vec();

    let postings: Vec<u32> = vec![
        1, 1, 1, 0, 0,
        2, 1, 2, 0, 2, 1, 0, 0,
        3, 1, 3, 0, 0,
        4, 2, 2, 0, 0,
    ];

    let blocks = b"[{\"text\":\"alpha beta gamma\",\"heading\":\"A\",\"docId\":\"a\",\"namespace\":\"docs\",\"len\":3},{\"text\":\"beta delta\",\"heading\":\"B\",\"docId\":\"b\",\"namespace\":\"guides\",\"len\":2}]".to_vec();

    let mut out = Vec::new();
    push_section(&mut out, &meta);
    push_section(&mut out, &lexicon);
    out.extend_from_slice(&(postings.len() as u32).to_le_bytes());
    for p in postings {
        out.extend_from_slice(&p.to_le_bytes());
    }
    push_section(&mut out, &blocks);
    out
}

fn push_section(out: &mut Vec<u8>, bytes: &[u8]) {
    out.extend_from_slice(&(bytes.len() as u32).to_le_bytes());
    out.extend_from_slice(bytes);
}

#[test]
fn mounts_pack_and_exposes_meta() {
    let bytes = build_test_pack_bytes();
    let pack = mount_pack_from_bytes(&bytes).expect("mount should succeed");

    assert_eq!(pack.meta.version, 3);
    assert_eq!(pack.meta.stats.blocks, 2);
    assert_eq!(pack.blocks.len(), 2);
    assert_eq!(pack.blocks[0], "alpha beta gamma");
    assert_eq!(pack.doc_ids[0].as_deref(), Some("a"));
    assert_eq!(pack.namespaces[1].as_deref(), Some("guides"));
}

#[test]
fn lexical_query_returns_expected_rank() {
    let bytes = build_test_pack_bytes();
    let pack = mount_pack_from_bytes(&bytes).expect("mount should succeed");

    let hits = query(
        &pack,
        "alpha beta",
        QueryOptions {
            top_k: 2,
            ..Default::default()
        },
    );

    assert_eq!(hits.len(), 2);
    assert_eq!(hits[0].source.as_deref(), Some("a"));
    assert_eq!(hits[1].source.as_deref(), Some("b"));
    assert!(hits[0].score > hits[1].score);
}

#[test]
fn namespace_filter_works() {
    let bytes = build_test_pack_bytes();
    let pack = mount_pack_from_bytes(&bytes).expect("mount should succeed");

    let hits = query(
        &pack,
        "beta",
        QueryOptions {
            top_k: 5,
            namespace: Some(vec!["docs".to_string()]),
            ..Default::default()
        },
    );

    assert_eq!(hits.len(), 1);
    assert_eq!(hits[0].namespace.as_deref(), Some("docs"));
}

#[test]
fn rust_migration_roundtrips_through_v5_verifier() {
    let bytes = build_test_pack_bytes();
    let migrated = migrate_v4_to_v5(&bytes).expect("migration should succeed");
    let verified = inspect_knowledge_image(&migrated.image).expect("migrated image should verify");
    assert_eq!(verified.state_root, migrated.state_root);
    assert_eq!(migrated.mappings.len(), 2);
    assert!(!migrated.receipt.is_empty());
}

#[test]
fn migrates_checked_in_v4_fixture() {
    let source = include_bytes!("../../../conformance/packs/verified-v4.knolo");
    let migrated = migrate_v4_to_v5(source).expect("checked-in V4 fixture should migrate");
    let verified = inspect_knowledge_image(&migrated.image).expect("migrated V4 fixture should verify");
    assert_eq!(verified.state_root, migrated.state_root);
    assert!(!migrated.mappings.is_empty());
}

#[test]
fn rejects_corrupted_v4_before_migration() {
    let source = include_bytes!("../../../conformance/packs/verified-v4.knolo");
    let mut corrupted = source.to_vec();
    let last = corrupted.len() - 1;
    corrupted[last] ^= 0x01;
    assert!(migrate_v4_to_v5(&corrupted).is_err());
}

#[test]
fn verifies_shared_v5_binary_fixture() {
    let encoded = include_str!("../../../conformance/v5/knowledge-image-v5.fixture.base64");
    let image = decode_base64(encoded);
    let verified = inspect_knowledge_image(&image).expect("shared V5 fixture should verify");
    assert_eq!(verified.state_root, "sha256-bc419264f60822bb8c601f01eb3020671e78056f4e6403ab6db087911d25d694");
    assert_eq!(verified.commit_digest, "sha256-7a6ed0a7e488ee085053d6d8d885141e0a8b6abd5c40bd552e4d2b10b721b177");
    assert_eq!(verified.segments.len(), 3);
}

#[test]
fn verifies_frozen_vqf_optional_index_fixture() {
    let encoded = include_str!("../../../conformance/vqf1/optional-query-index.fixture.base64");
    let image = decode_base64(encoded);
    let verified = inspect_knowledge_image(&image).expect("VQF optional-index fixture should verify");
    assert_eq!(verified.state_root, "sha256-979904b0ce8920b8c12717a92cdd3f777b901c34f682e4023290241089bc694a");
    assert_eq!(verified.commit_digest, "sha256-7e7d49d8b1f69c378e3dfcc1ad013f67b8b3dc69e5b98c801ded964733582d22");
    assert_eq!(verified.segments.len(), 4);
    assert_eq!(verified.segments.last().unwrap().kind, 129);
}

#[test]
fn required_vqf_object_fixture_mounts_with_rust_decoder() {
    let encoded = include_str!("../../../conformance/vqf1/required-object-vqf.fixture.base64");
    let image = decode_base64(encoded);
    let manifest = include_str!("../../../conformance/vqf1/manifest.json");
    assert!(manifest.contains("sha256-b0552548736f38d52659241370db39cff2f08bc7b6bdf48260316a4458c521d7"));
    assert!(manifest.contains("\"objectCount\": 40"));
    let mounted = mount_knowledge_image(&image).expect("required VQF object fixture should mount");
    assert_eq!(mounted.state_root, "sha256-e1dd5cc717c1fcb94ed999685705c87f5ef20ced62bf5dae37ad55b5a0f66fee");
    assert_eq!(mounted.commit_digest, "sha256-dfa4142702721a52039567f9f76120a4e8c8aedcb9d2f47c11a366c03cbc3d4c");
    assert_eq!(mounted.objects.len(), 40);
    assert_eq!(mounted.segments.iter().map(|segment| (segment.kind, segment.flags)).collect::<Vec<_>>(), vec![(1, 1), (2, 0), (3, 0)]);
}

#[test]
fn vqf_envelope_boundary_is_validated_before_body_decode() {
    let image = decode_base64(include_str!("../../../conformance/vqf1/required-object-vqf.fixture.base64"));
    let payload = &image[272 + 48..272 + 2287];
    let (logical, physical) = inspect_vqf_envelope(payload, 1).expect("object envelope should validate");
    assert_eq!(logical, 19858);
    assert_eq!(physical, 2183);
}

#[test]
fn required_vqf_event_fixture_mounts_with_rust_decoder() {
    let image = decode_base64(include_str!("../../../conformance/vqf1/required-event-vqf.fixture.base64"));
    let mounted = mount_knowledge_image(&image).expect("required VQF event fixture should mount");
    assert_eq!(mounted.state_root, "sha256-c9ef511f748fe0e15191ff9020c4d3eb00e09da1b5088319c6ec3215e4868eb6");
    assert_eq!(mounted.commit_digest, "sha256-c0c6d24c1be3e74cc004ccc83b15ed16ffaf342215db426199fbad535f44076e");
    assert_eq!(mounted.objects.len(), 2);
    assert_eq!(mounted.events.len(), 2);
    assert_eq!(mounted.segments.iter().map(|segment| (segment.kind, segment.flags)).collect::<Vec<_>>(), vec![(1, 0), (2, 1), (3, 0)]);
}

#[test]
fn v5_runtime_diagnostics_and_studio_roots_match_shared_fixture() {
    let bytes = decode_base64(include_str!("../../../conformance/v5/knowledge-image-v5.fixture.base64"));
    let diagnostics = inspect_knowledge_runtime_v5(&bytes).expect("shared V5 fixture diagnostics should verify");
    assert_eq!(diagnostics.image.object_count, 1);
    assert_eq!(diagnostics.image.event_count, 1);
    assert_eq!(diagnostics.image.segment_count, 3);
    assert_eq!(diagnostics.diagnostics_root, "sha256-ba488f235ca6e6df08de7100f607c8e713f840f50305b5fea028a8ed9f0ecd7b");

    let studio = inspect_knowledge_studio_management_v5(&bytes).expect("shared V5 Studio snapshot should verify");
    assert!(studio.read_only);
    assert!(!studio.capabilities.mutate_image);
    assert_eq!(studio.management_root, "sha256-911b45a02b1e868d54bea035acfa345e604f3d68224f00b0661b2a9d3cf25285");
    let fixture = include_str!("../../../conformance/v5/runtime-diagnostics-studio-v1.fixture.json");
    assert!(fixture.contains(&diagnostics.diagnostics_root));
    assert!(fixture.contains(&studio.management_root));
}

#[test]
fn v5_eql_matches_shared_query_roots() {
    let bytes = decode_base64(include_str!("../../../conformance/v5/knowledge-image-v5.fixture.base64"));
    let image = mount_knowledge_image(&bytes).expect("shared V5 fixture should mount");
    let result = query_knowledge_image_v5(&image, "FROM metadata SEARCH \"hello\" LIMIT 10").expect("V5 EQL should execute");
    assert_eq!(result.state_root, "sha256-bc419264f60822bb8c601f01eb3020671e78056f4e6403ab6db087911d25d694");
    assert_eq!(result.plan_root, "sha256-832b843bb24c188ec60f54689a2e6c3af7c4c8c1121c3c8fa782a89b06db5d11");
    assert_eq!(result.result_root, "sha256-577f70602232871a16191a9648ddac3a8788f9508898ddad2f6a287efb489f9b");
    assert_eq!(result.hits.len(), 1);
}

#[test]
fn v5_policy_matches_shared_authorization_root() {
    let bytes = decode_base64(include_str!("../../../conformance/v5/knowledge-image-v5.fixture.base64"));
    let image = mount_knowledge_image(&bytes).expect("shared V5 fixture should mount");
    let query_result = query_knowledge_image_v5(&image, "FROM metadata SEARCH \"hello\" LIMIT 10").expect("V5 EQL should execute");
    let authorization = evaluate_knowledge_query_policy_v5(&image, &query_result, &KnowledgePolicyV1 { default: "deny".into(), rules: Vec::new() }, "anonymous", "query").expect("policy should evaluate");
    assert_eq!(authorization.policy_root, "sha256-92a33041498984ee8303a0862158a6624776418fd5b854fb293d66e63febee9f");
    assert_eq!(authorization.authorization_root, "sha256-df948ba76cacb47bdaf9ca02f4a52529747c9e4de91b9b9d04543a2ecb50e637");
    assert_eq!(authorization.decision, "deny");
}

#[test]
fn v5_authority_envelope_root_and_injected_verifier_match() {
    let bytes = decode_base64(include_str!("../../../conformance/v5/knowledge-image-v5.fixture.base64"));
    let image = mount_knowledge_image(&bytes).expect("shared V5 fixture should mount");
    let query_result = query_knowledge_image_v5(&image, "FROM metadata SEARCH \"hello\" LIMIT 10").expect("V5 EQL should execute");
    let authorization = evaluate_knowledge_query_policy_v5(&image, &query_result, &KnowledgePolicyV1 { default: "deny".into(), rules: Vec::new() }, "anonymous", "query").expect("policy should evaluate");
    let envelope = KnowledgeAuthorityEnvelopeV1 { version: 1, issuer: "root".into(), subject: "anonymous".into(), authorization_root: authorization.authorization_root.clone(), keyring_root: None, issued_at: 0, expires_at: 200, algorithm: "test-v1".into(), key_id: None, delegations: Vec::new(), signature: vec![7, 8] };
    assert_eq!(authority_envelope_root_v1(&envelope), "sha256-ba807df11575c870d3022a487418b0cd1e5fb021fb603e046b71b73b5db16a92");
    let rotated = KnowledgeAuthorityEnvelopeV1 { key_id: Some("root-2026".into()), ..envelope.clone() };
    assert_eq!(authority_envelope_root_v1(&rotated), "sha256-0262cc90f2e6e37096d33421d819c648b5330ccdd712d918ad799ca9fca36f52");
    let verified = verify_knowledge_authority_envelope_v5(&image, &query_result, &KnowledgePolicyV1 { default: "deny".into(), rules: Vec::new() }, &authorization, &envelope, 100, |_principal, _algorithm, _key_id| Some(vec![1]), |algorithm, key, _message, signature| algorithm == "test-v1" && key == [1] && signature == [7, 8]).expect("injected verifier should accept");
    assert_eq!(verified.delegation_depth, 0);
    let anchored = KnowledgeAuthorityEnvelopeV1 { keyring_root: Some("sha256-100546c50640211880e55a9b4bbb8d45c5df1f126576eb18db39133805886182".into()), ..envelope.clone() };
    assert_eq!(authority_envelope_root_v1(&anchored), "sha256-8958f2ebaeb2bf0c462f864ceac9e938e96e745729239fee3da58d7d38016a48");
    let anchored_verified = verify_knowledge_authority_envelope_with_keyring_root_v5(&image, &query_result, &KnowledgePolicyV1 { default: "deny".into(), rules: Vec::new() }, &authorization, &anchored, 100, Some("sha256-100546c50640211880e55a9b4bbb8d45c5df1f126576eb18db39133805886182"), |_principal, _algorithm, _key_id| Some(vec![1]), |algorithm, key, _message, signature| algorithm == "test-v1" && key == [1] && signature == [7, 8]).expect("anchored verifier should accept");
    assert_eq!(anchored_verified.keyring_root.as_deref(), Some("sha256-100546c50640211880e55a9b4bbb8d45c5df1f126576eb18db39133805886182"));
    assert!(verify_knowledge_authority_envelope_with_keyring_root_v5(&image, &query_result, &KnowledgePolicyV1 { default: "deny".into(), rules: Vec::new() }, &authorization, &anchored, 100, Some("sha256-"), |_principal, _algorithm, _key_id| Some(vec![1]), |algorithm, key, _message, signature| algorithm == "test-v1" && key == [1] && signature == [7, 8]).is_err());
}

#[test]
fn v5_key_rotation_roots_match_typescript_contract() {
    let key = KnowledgeAuthorityKeyV1 { version: 1, principal: "root".into(), key_id: "root-old".into(), algorithm: "Ed25519".into(), public_key: (1u8..=32).collect(), not_before: Some(0), not_after: None, revoked_at: None };
    let record = KnowledgeKeyRotationRecordV1 { version: 1, kind: "key-rotation".into(), issuer: "root".into(), issuer_key_id: "root-old".into(), principal: "root".into(), previous_key_id: Some("root-old".into()), key_id: "root-2027".into(), algorithm: "Ed25519".into(), public_key: (1u8..=32).rev().collect(), not_before: 100, not_after: None, revoked_at: None, issued_at: 100, expires_at: 500, signature: vec![7, 8] };
    let keyring = KnowledgeAuthorityKeyringV1 { version: 1, sequence: 1, keys: vec![key], rotations: vec![record.clone()] };
    assert_eq!(key_rotation_root_v1(&record), "sha256-13d38c0bf947274f714ef66483ce92dfbb5d7f10f0d4a49434a1ddac4eb52ea4");
    assert_eq!(authority_keyring_root_v1(&keyring), "sha256-100546c50640211880e55a9b4bbb8d45c5df1f126576eb18db39133805886182");
}

#[test]
fn v5_authority_session_root_matches_typescript_contract() {
    assert_eq!(authority_session_root_v1(
        "sha256-13ab8579c3e6e228ac89d40bdb70a2bea49eb3b397fa0714ead40d691fef510e",
        "sha256-efc0fda6c442ea927e41d9f958e3ba2905ce8f8d61f862f14c766fa21a01a66b",
        "sha256-fa5dd65b4ebed5d2d6d25becf4d1776bbce8065faee8e5af9fa24e106cf18b85",
        "sha256-014c4b9bd7703c5d5d19ccbc876110d3829a61b62478576e8333f40439ac0f2d",
        "sha256-cbb1a4834dbf165a2ab848eb1b69e11fd6f8fc081a7fab706f695ad7b6a00c23",
        Some("sha256-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"),
    ), "sha256-4987a5d07dfce422bab73c7f211f31a77a595317d391099458bd878ca4ea0595");
}

#[test]
fn v5_sync_summary_root_matches_typescript_contract() {
    let digest = |value: &str| format!("sha256-{}", value.repeat(64));
    let parents = vec![digest("3")];
    assert_eq!(sync_summary_root_v1(&digest("1"), &digest("2"), 3, &parents, &digest("4"), &digest("5"), Some(&digest("6"))), "sha256-ee0e65a223dbe317f38b214e8dab2ccde1387effcdb6cd87e9bfd0651d8dd931");
}

#[test]
fn v5_sync_message_roots_match_typescript_contract() {
    let digest = |value: &str| format!("sha256-{}", value.repeat(64));
    let summary = "sha256-ee0e65a223dbe317f38b214e8dab2ccde1387effcdb6cd87e9bfd0651d8dd931".to_string();
    let keyring = Some(digest("6"));
    let object_ids: Vec<String> = Vec::new();
    let event_ids: Vec<String> = Vec::new();
    let request_id = "sha256-667cdb2ecf98688a4461c9ff7e6bd62396e3d11bd740343764c79b6f37f62ae1".to_string();
    let request_root = sync_request_root_v1(&request_id, "local", &summary, &object_ids, &event_ids, "Ed25519", Some("local-1"), keyring.as_deref(), &[1, 2, 3, 4], 100, 300, &[7, 8]);
    assert_eq!(request_root, "sha256-ca556127c2ff52ca08bf5e2a42cdd89380e3694a4b109916933261051df67d3d");
    let response_root = sync_response_root_v1(&request_root, "peer", &summary, "equal", &object_ids, &event_ids, "Ed25519", Some("peer-1"), keyring.as_deref(), 100, 300, &[9, 10]);
    assert_eq!(response_root, "sha256-2b040a5d533ba543b57d381dbe2b8f8a84f3445f5c74906d3aa441c7aec14b44");
}

#[test]
fn legacy_migration_matches_shared_cross_runtime_image() {
    let source = decode_base64(include_str!("../../../conformance/packs/legacy-v3-migration.fixture.base64"));
    let expected = decode_base64(include_str!("../../../conformance/v5/migrated-legacy-v3.fixture.base64"));
    let migrated = migrate_v4_to_v5(&source).expect("legacy fixture should migrate");
    assert_eq!(migrated.image, expected);
    assert_eq!(migrated.state_root, "sha256-e49edad45514b6ca08f2d350a094ff7750bfc7b833ac8b2ed17ddf7cafd3037c");
}

#[test]
fn v4_claims_and_agents_migration_matches_shared_image() {
    let source = decode_base64(include_str!("../../../conformance/packs/v4-claims-agents-migration.fixture.base64"));
    let expected = decode_base64(include_str!("../../../conformance/v5/migrated-v4-claims-agents.fixture.base64"));
    let migrated = migrate_v4_to_v5(&source).expect("claims and agents fixture should migrate");
    assert_eq!(migrated.image, expected);
    assert_eq!(migrated.state_root, "sha256-fbd098cf220b414a1dea60fe237da2bfbe4728831db6bd6f43b3c8125987d059");
}

#[test]
fn verifies_shared_transaction_snapshot_fixture() {
    let image = decode_base64(include_str!("../../../conformance/v5/transaction-snapshot.fixture.base64"));
    let verified = inspect_knowledge_image(&image).expect("transaction snapshot should verify");
    assert_eq!(verified.state_root, "sha256-c9ef511f748fe0e15191ff9020c4d3eb00e09da1b5088319c6ec3215e4868eb6");
    assert_eq!(verified.commit_digest, "sha256-c0c6d24c1be3e74cc004ccc83b15ed16ffaf342215db426199fbad535f44076e");
}

fn append_optional_segment(image: &[u8], kind: u8, payload: &[u8], digest_hex: &str) -> Vec<u8> {
    let mut out = image.to_vec();
    out.extend_from_slice(b"KSEG");
    out.push(kind);
    out.push(1);
    out.extend_from_slice(&0u16.to_le_bytes());
    out.extend_from_slice(&(payload.len() as u64).to_le_bytes());
    let mut digest = [0u8; 32];
    for (i, chunk) in digest_hex.as_bytes().chunks(2).enumerate() {
        digest[i] = u8::from_str_radix(std::str::from_utf8(chunk).unwrap(), 16).unwrap();
    }
    out.extend_from_slice(&digest);
    out.extend_from_slice(payload);
    out
}

#[test]
fn old_reader_skips_kind_129_when_required_segments_are_ordinary() {
    let image = decode_base64(include_str!("../../../conformance/v5/knowledge-image-v5.fixture.base64"));
    let original = inspect_knowledge_image(&image).expect("shared V5 fixture should verify");
    let extended = append_optional_segment(
        &image,
        129,
        b"vqf-query-index-skip-test",
        "b0d709a67c90aa275b97b78997a947d90de8c06f77b429e27ff1f49fe76e3116",
    );
    let verified = inspect_knowledge_image(&extended).expect("kind 129 should be skipped");
    assert_eq!(verified.state_root, original.state_root);
    assert_eq!(verified.segments.last().map(|segment| segment.kind), Some(129));
    assert_eq!(verified.segments.last().map(|segment| segment.flags), Some(0));
}

// The images below were forged with an intact digest chain (roots, segment
// digests, commit digest, and superblock checksum all recomputed) so that
// only the segment order differs from a valid image. KIP-0002 defines the
// object segment as sorted by object ID and the event segment by event ID.
#[test]
fn rejects_object_segment_not_sorted_by_id() {
    let image = decode_base64(
        "S05MT1Y1AAAFAAAAgAAAAEtOTE9TQjEAAQAAAAAAAAAVBQAAAAAAAG0DAAAAAAAANgL+II1uzvTEsTSNxXjMkxwLDL0Z32SyMRpl
/+I+sDjubHPAf/PdFR5JFvDqDLK6kaV1lUB76JC5O+K2rCodBEhFAQLIensVlyRP0gCx7Zvo4csoepCqWqbvVDVu1bzIAAAAAAAA
AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA
AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABLU0VHAQEAAMEBAAAAAAAAdQ6RgPEV++7QCg3x
OzJDHNDv0ebg2ZRFbu62xVNaYGiEpGVieXRlc0VvYmotMGJpZHhHc2hhMjU2LTY0NGQ3OTFjNzAxMGRkMThjZDRkMGJlOTA1MWZh
NzJhOWE5MjA4ZGJjZTQzMTZkNjNhNWE0YzUyMTg1ZTcwN2Zka2luZGhtZXRhZGF0YWRtZXRhoWFpAKRlYnl0ZXNFb2JqLTNiaWR4
R3NoYTI1Ni00NzBmOTNhYjFiNjc1YWE5NWNkODAxNGE1OTkwNzZkNWY5OGZmMjkxM2E1YzdkN2UwMzcyZmE3NzlmODRiMTE3ZGtp
bmRobWV0YWRhdGFkbWV0YaFhaQOkZWJ5dGVzRW9iai0yYmlkeEdzaGEyNTYtNDQ1NGViZTEwZTM2MjRlNWEyNTVkNmJiMzA0MmQy
N2NiMWQ2MDE3ZGY5MDQxOWYwYjY5ZGRiZWZkMzI4OGM3N2RraW5kaG1ldGFkYXRhZG1ldGGhYWkCpGVieXRlc0VvYmotMWJpZHhH
c2hhMjU2LTExMDRlNzQ1ZWNkZDRkOWZhYTZiOTE5NTRjMTZjMDNiZWQ4M2ZmZjNlYzQyOWFlNzMzZWViNmVmZjlmYTQ4Mzlka2lu
ZGhtZXRhZGF0YWRtZXRhoWFpAUtTRUcCAQAA5AEAAAAAAACEX+tjT2xzjRWOzZ8mZKHp6Amb5qdS7lFfOafeTjSFuIGqZWFjdG9y
Z2ZpeHR1cmVsYWN0b3JDb3VudGVyAWJpZHhHc2hhMjU2LWEwNWI0YmYxY2NjOGJjYjU5NDAyNWVhYzljNjNkOTdjOTg2ZDJiNTk4
MjQ5Y2FmOTNmOTE0OTlmYjVmNTBlZjRka2luZGxtZXRhZGF0YS5wdXRncGFyZW50c4BncGF5bG9hZHhHc2hhMjU2LTY0NGQ3OTFj
NzAxMGRkMThjZDRkMGJlOTA1MWZhNzJhOWE5MjA4ZGJjZTQzMTZkNjNhNWE0YzUyMTg1ZTcwN2ZqcHJvdmVuYW5jZaFob2JqZWN0
SWR4R3NoYTI1Ni02NDRkNzkxYzcwMTBkZDE4Y2Q0ZDBiZTkwNTFmYTcyYTlhOTIwOGRiY2U0MzE2ZDYzYTVhNGM1MjE4NWU3MDdm
ZnRhcmdldHhHc2hhMjU2LTY0NGQ3OTFjNzAxMGRkMThjZDRkMGJlOTA1MWZhNzJhOWE5MjA4ZGJjZTQzMTZkNjNhNWE0YzUyMTg1
ZTcwN2ZtdHJhbnNhY3Rpb25JZHhHc2hhMjU2LTA1NGJmNzNiZmYxMzZlYjhlNjU0OWJkMjgxNjQ2MmNkNTZkMmJlYWE2Y2I4OTRj
MDY1OTdjODkzYTNlNzE3MjZndmVyc2lvbgFLU0VHAwEAAD0DAAAAAAAAVTM/iYTMGNro4+3+vo+IUf7lc4tG2JaospBPifXJwCWt
ZWFjdG9yZ2ZpeHR1cmVpZXZlbnRSb290eEdzaGEyNTYtYjJjNWM5ODdkNGZkNTJiMzBiMDgyNWVlMmRmMmFmZGQyMGJmM2MxN2Nh
ZWM1ZDYyM2Q0OTM0NDk3MjMwMDk2NHJldmVudFNlZ21lbnREaWdlc3R4R3NoYTI1Ni04NDVmZWI2MzRmNmM3MzhkMTU4ZWNkOWYy
NjY0YTFlOWU4MDk5YmU2YTc1MmVlNTE1ZjM5YTdkZTRlMzQ4NWI4am9iamVjdFJvb3R4R3NoYTI1Ni00ZDBhYTQ4NGFmNmRlZTRj
ZTcxYjAyNzlmNjE3OGZkODZmMWI3N2QxYTU4YTU4NzRkYTM1MjlkMjJhYTgzYzA4c29iamVjdFNlZ21lbnREaWdlc3R4R3NoYTI1
Ni03NTBlOTE4MGYxMTVmYmVlZDAwYTBkZjEzYjMyNDMxY2QwZWZkMWU2ZTBkOTk0NDU2ZWVlYjZjNTUzNWE2MDY4Z3BhcmVudHOA
anBvbGljeVJvb3R4R3NoYTI1Ni05MmEzMzA0MTQ5ODk4NGVlODMwM2EwODYyMTU4YTY2MjQ3NzY0MThmZDViODU0ZmIyOTNkNjZl
NjNmZWJlZTlmb3J1bnRpbWVDb250cmFjdHhHc2hhMjU2LTIxYzE0Y2JmOTEzOWI3Y2IzMTg2ZTkwODE2Njg2NjhhN2RhYjc2MmY0
OTBhMTFjNGE4NmJlZDVjMGVhZDJjYThqc2NoZW1hUm9vdHhHc2hhMjU2LWJhYmFmNjRjMWMwZTY3MzQxMTUwNGI5ZDAxNWY2MmU3
MjNiOTA1ODAzNWI3ZDVlNTY3OGJiYjMwMTYzYTVlODZoc2VxdWVuY2UBb3RyYW5zYWN0aW9uUm9vdHhHc2hhMjU2LWVhNTNmYzI3
NDcwNTcwODJiNmM3NWQ1NGUyMGZlMjIwZGMwMGE1YTI4OTM1ZGI0MGZiZDcwMGZmYzdhNmY3YzlndmVyc2lvbgFldmlld3OhZ2xl
eGljYWx4R3NoYTI1Ni1lYTQ5MjA1NDFmNzlmZjFkMWRmOWQ2ZWEwNWY2NDQ2MzIzN2ZkYmQyM2M4ODhlZDMyODY4MTMyMzg3MjRl
YTk2",
    );
    assert!(inspect_knowledge_image(&image).is_err());
}

#[test]
fn rejects_duplicate_objects() {
    let image = decode_base64(
        "S05MT1Y1AAAFAAAAgAAAAEtOTE9TQjEAAQAAAAAAAABBBAAAAAAAAG0DAAAAAAAAQaclP9sxJ5JsxSUrgxe/ocE9RpjhqkOvbK+P
GlsOJovVWTnou5UM1J87vsP781QhSS4oUwSTb9St1y38/Bd4Qh75hslArcqFrIfgM4clPhgzgtBx/mHVekMcnCW8+xqmAAAAAAAA
AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA
AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABLU0VHAQEAAO0AAAAAAAAARoiay5Ta6C63PbZ/
7Rw7M4nBWaoja1tZftofKLufHEyCpGVieXRlc0VoZWxsb2JpZHhHc2hhMjU2LTliZTRhYmZkZjUwY2QzZDMwYTNiYmNmMGFkYTM4
ZjBiNDE0ODQ5NTE4YWU0NjVmMzJkNDE1MzQwZjA1NDU1MjZka2luZGhtZXRhZGF0YWRtZXRhoWd2ZXJzaW9uAaRlYnl0ZXNFaGVs
bG9iaWR4R3NoYTI1Ni05YmU0YWJmZGY1MGNkM2QzMGEzYmJjZjBhZGEzOGYwYjQxNDg0OTUxOGFlNDY1ZjMyZDQxNTM0MGYwNTQ1
NTI2ZGtpbmRobWV0YWRhdGFkbWV0YaFndmVyc2lvbgFLU0VHAgEAAOQBAAAAAAAAXQpJR1q/N4MOpbkR5qOhkR2dpLFOSWUiqE7L
HR9qPG+BqmVhY3RvcmdmaXh0dXJlbGFjdG9yQ291bnRlcgFiaWR4R3NoYTI1Ni1hYjVhMzkyOGZjMzViMGYyOGM4NTEyZDM1YzYz
YThjZjIyMmNjM2U2NDJlOTc4MmU5MGI4Y2VmMjhkMWRkNjc5ZGtpbmRsbWV0YWRhdGEucHV0Z3BhcmVudHOAZ3BheWxvYWR4R3No
YTI1Ni05YmU0YWJmZGY1MGNkM2QzMGEzYmJjZjBhZGEzOGYwYjQxNDg0OTUxOGFlNDY1ZjMyZDQxNTM0MGYwNTQ1NTI2anByb3Zl
bmFuY2WhaG9iamVjdElkeEdzaGEyNTYtOWJlNGFiZmRmNTBjZDNkMzBhM2JiY2YwYWRhMzhmMGI0MTQ4NDk1MThhZTQ2NWYzMmQ0
MTUzNDBmMDU0NTUyNmZ0YXJnZXR4R3NoYTI1Ni05YmU0YWJmZGY1MGNkM2QzMGEzYmJjZjBhZGEzOGYwYjQxNDg0OTUxOGFlNDY1
ZjMyZDQxNTM0MGYwNTQ1NTI2bXRyYW5zYWN0aW9uSWR4R3NoYTI1Ni0wNTRiZjczYmZmMTM2ZWI4ZTY1NDliZDI4MTY0NjJjZDU2
ZDJiZWFhNmNiODk0YzA2NTk3Yzg5M2EzZTcxNzI2Z3ZlcnNpb24BS1NFRwMBAAA9AwAAAAAAAHTlNvxEC7hCdS9nnCagNSw2MZ9p
IdJpb9G9uDdmJdQxrWVhY3RvcmdmaXh0dXJlaWV2ZW50Um9vdHhHc2hhMjU2LWM2MWVlNjZhOTg2N2QzNjM0Mzk3ZWM2MmYxNmM0
MDFjMDY4NzkzYjA3OGM3YjVmZGQ2NTcyNTY5N2VhYjg5MDByZXZlbnRTZWdtZW50RGlnZXN0eEdzaGEyNTYtNWQwYTQ5NDc1YWJm
Mzc4MzBlYTViOTExZTZhM2ExOTExZDlkYTRiMTRlNDk2NTIyYTg0ZWNiMWQxZjZhM2M2ZmpvYmplY3RSb290eEdzaGEyNTYtNDAw
YzA3MTA5ODZjYjNiYzEyM2ZkOTIzNmExODJhY2M2ZTFiMzFjZmZhZGU4YmI2NGJmN2IwMzBlOGM4NmFiY3NvYmplY3RTZWdtZW50
RGlnZXN0eEdzaGEyNTYtNDY4ODlhY2I5NGRhZTgyZWI3M2RiNjdmZWQxYzNiMzM4OWMxNTlhYTIzNmI1YjU5N2VkYTFmMjhiYjlm
MWM0Y2dwYXJlbnRzgGpwb2xpY3lSb290eEdzaGEyNTYtOTJhMzMwNDE0OTg5ODRlZTgzMDNhMDg2MjE1OGE2NjI0Nzc2NDE4ZmQ1
Yjg1NGZiMjkzZDY2ZTYzZmViZWU5Zm9ydW50aW1lQ29udHJhY3R4R3NoYTI1Ni0yMWMxNGNiZjkxMzliN2NiMzE4NmU5MDgxNjY4
NjY4YTdkYWI3NjJmNDkwYTExYzRhODZiZWQ1YzBlYWQyY2E4anNjaGVtYVJvb3R4R3NoYTI1Ni1iYWJhZjY0YzFjMGU2NzM0MTE1
MDRiOWQwMTVmNjJlNzIzYjkwNTgwMzViN2Q1ZTU2NzhiYmIzMDE2M2E1ZTg2aHNlcXVlbmNlAW90cmFuc2FjdGlvblJvb3R4R3No
YTI1Ni1lYTUzZmMyNzQ3MDU3MDgyYjZjNzVkNTRlMjBmZTIyMGRjMDBhNWEyODkzNWRiNDBmYmQ3MDBmZmM3YTZmN2M5Z3ZlcnNp
b24BZXZpZXdzoWdsZXhpY2FseEdzaGEyNTYtZWE0OTIwNTQxZjc5ZmYxZDFkZjlkNmVhMDVmNjQ0NjMyMzdmZGJkMjNjODg4ZWQz
Mjg2ODEzMjM4NzI0ZWE5Ng==",
    );
    assert!(inspect_knowledge_image(&image).is_err());
}

#[test]
fn rejects_event_segment_not_sorted_by_id() {
    let image = decode_base64(
        "S05MT1Y1AAAFAAAAgAAAAEtOTE9TQjEAAQAAAAAAAADoBwAAAAAAAG0DAAAAAAAAQB4QSCcQQuCorIdJexOeZAXvS6vncMkHO7ur
E7Mru0Xma/KIZ6G0SxehkoMZ7ZWloukp4VHnCbWw5kEO2JPEOS6ZSP7DuZil1Ho2ZZ0s1Wn3gAqaw5JmxAjcEIi0KMKyAAAAAAAA
AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA
AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABLU0VHAQEAAHcAAAAAAAAAwO3evCZkNOG9utma
uXRDVC8jA5PLMaG7nR60yvLhG4+BpGVieXRlc0VoZWxsb2JpZHhHc2hhMjU2LTliZTRhYmZkZjUwY2QzZDMwYTNiYmNmMGFkYTM4
ZjBiNDE0ODQ5NTE4YWU0NjVmMzJkNDE1MzQwZjA1NDU1MjZka2luZGhtZXRhZGF0YWRtZXRhoWd2ZXJzaW9uAUtTRUcCAQAAAQYA
AAAAAAAVPYm0pUJCzLyTgINVE2ApjDnUe1T7gFU7g/2r2zWa9YSqZWFjdG9yYWFsYWN0b3JDb3VudGVyBGJpZHhHc2hhMjU2LWUy
YzdkNjhlNGE0ODFiYTM0NjI1OWFiMTEzYzg5Y2VjMWQyZjczNzAzZTA4ZGIyNzVhYTA3NGNhMzJhZjNjMWZka2luZGFrZ3BhcmVu
dHOAZ3BheWxvYWR4R3NoYTI1Ni1mZDJiOGUyOTBiNWFiNDI4NTFmZTc1MjM2MzUyYjFjNzM1MWMzMTRiZjk0Y2VmNjZkNjUwYzJi
OGQ4NzQ3MjdlanByb3ZlbmFuY2WgZnRhcmdldHhHc2hhMjU2LWZkMmI4ZTI5MGI1YWI0Mjg1MWZlNzUyMzYzNTJiMWM3MzUxYzMx
NGJmOTRjZWY2NmQ2NTBjMmI4ZDg3NDcyN2VtdHJhbnNhY3Rpb25JZHhHc2hhMjU2LWZkMmI4ZTI5MGI1YWI0Mjg1MWZlNzUyMzYz
NTJiMWM3MzUxYzMxNGJmOTRjZWY2NmQ2NTBjMmI4ZDg3NDcyN2VndmVyc2lvbgGqZWFjdG9yYWFsYWN0b3JDb3VudGVyA2JpZHhH
c2hhMjU2LTYwYjc1MDdhZDc1OTFmYWQ0OGEzMTE5NmE1ZTI5YzJkMDJhN2Q1N2E1NTcxMjgxZDg2NWE1NDNlMWY0Zjg4Nzhka2lu
ZGFrZ3BhcmVudHOAZ3BheWxvYWR4R3NoYTI1Ni1mZDJiOGUyOTBiNWFiNDI4NTFmZTc1MjM2MzUyYjFjNzM1MWMzMTRiZjk0Y2Vm
NjZkNjUwYzJiOGQ4NzQ3MjdlanByb3ZlbmFuY2WgZnRhcmdldHhHc2hhMjU2LWZkMmI4ZTI5MGI1YWI0Mjg1MWZlNzUyMzYzNTJi
MWM3MzUxYzMxNGJmOTRjZWY2NmQ2NTBjMmI4ZDg3NDcyN2VtdHJhbnNhY3Rpb25JZHhHc2hhMjU2LWZkMmI4ZTI5MGI1YWI0Mjg1
MWZlNzUyMzYzNTJiMWM3MzUxYzMxNGJmOTRjZWY2NmQ2NTBjMmI4ZDg3NDcyN2VndmVyc2lvbgGqZWFjdG9yYWFsYWN0b3JDb3Vu
dGVyAWJpZHhHc2hhMjU2LTQxNDYyZjNlZTQ1ZGFlYmU3MWViYjRmMGZkMWFhNjZjMWM3NTU2NDZhYmZiNGIxOTYyNDI2ZjJhNDRi
NDZiMmZka2luZGFrZ3BhcmVudHOAZ3BheWxvYWR4R3NoYTI1Ni1mZDJiOGUyOTBiNWFiNDI4NTFmZTc1MjM2MzUyYjFjNzM1MWMz
MTRiZjk0Y2VmNjZkNjUwYzJiOGQ4NzQ3MjdlanByb3ZlbmFuY2WgZnRhcmdldHhHc2hhMjU2LWZkMmI4ZTI5MGI1YWI0Mjg1MWZl
NzUyMzYzNTJiMWM3MzUxYzMxNGJmOTRjZWY2NmQ2NTBjMmI4ZDg3NDcyN2VtdHJhbnNhY3Rpb25JZHhHc2hhMjU2LWZkMmI4ZTI5
MGI1YWI0Mjg1MWZlNzUyMzYzNTJiMWM3MzUxYzMxNGJmOTRjZWY2NmQ2NTBjMmI4ZDg3NDcyN2VndmVyc2lvbgGqZWFjdG9yYWFs
YWN0b3JDb3VudGVyAmJpZHhHc2hhMjU2LTAyMjkzZTFlZWIxMDAxMDgxYjg4YTkyYjdlYjAzMzUzNDllNzMzMGExMWE4YTczY2Mz
MTQ2ZGFlNTEzYWVhNmJka2luZGFrZ3BhcmVudHOAZ3BheWxvYWR4R3NoYTI1Ni1mZDJiOGUyOTBiNWFiNDI4NTFmZTc1MjM2MzUy
YjFjNzM1MWMzMTRiZjk0Y2VmNjZkNjUwYzJiOGQ4NzQ3MjdlanByb3ZlbmFuY2WgZnRhcmdldHhHc2hhMjU2LWZkMmI4ZTI5MGI1
YWI0Mjg1MWZlNzUyMzYzNTJiMWM3MzUxYzMxNGJmOTRjZWY2NmQ2NTBjMmI4ZDg3NDcyN2VtdHJhbnNhY3Rpb25JZHhHc2hhMjU2
LWZkMmI4ZTI5MGI1YWI0Mjg1MWZlNzUyMzYzNTJiMWM3MzUxYzMxNGJmOTRjZWY2NmQ2NTBjMmI4ZDg3NDcyN2VndmVyc2lvbgFL
U0VHAwEAAD0DAAAAAAAAcEVC5sfEgVlTQmZlLq5PFLsN5KsjONF+GF4uxuKK2j6tZWFjdG9yZ2ZpeHR1cmVpZXZlbnRSb290eEdz
aGEyNTYtY2IwYTNmOTE4ZTg2MWI4ZWUzMWFhOTdmZTE5YzBlMzg4N2FiZWIxODMwMDNlNjM1MjBlZmVlNzEzYjAxOGI4NXJldmVu
dFNlZ21lbnREaWdlc3R4R3NoYTI1Ni0xNTNkODliNGE1NDI0MmNjYmM5MzgwODM1NTEzNjAyOThjMzlkNDdiNTRmYjgwNTUzYjgz
ZmRhYmRiMzU5YWY1am9iamVjdFJvb3R4R3NoYTI1Ni00MzMxYWNhYjM5OWZkYzNlNTJjNTA4M2NlMzZhMzM4Njc4NTNlMzRlZDg5
MjMyYzllMzJiNjNlYTY2YzFmNDJic29iamVjdFNlZ21lbnREaWdlc3R4R3NoYTI1Ni1jMGVkZGViYzI2NjQzNGUxYmRiYWQ5OWFi
OTc0NDM1NDJmMjMwMzkzY2IzMWExYmI5ZDFlYjRjYWYyZTExYjhmZ3BhcmVudHOAanBvbGljeVJvb3R4R3NoYTI1Ni05MmEzMzA0
MTQ5ODk4NGVlODMwM2EwODYyMTU4YTY2MjQ3NzY0MThmZDViODU0ZmIyOTNkNjZlNjNmZWJlZTlmb3J1bnRpbWVDb250cmFjdHhH
c2hhMjU2LTIxYzE0Y2JmOTEzOWI3Y2IzMTg2ZTkwODE2Njg2NjhhN2RhYjc2MmY0OTBhMTFjNGE4NmJlZDVjMGVhZDJjYThqc2No
ZW1hUm9vdHhHc2hhMjU2LWJhYmFmNjRjMWMwZTY3MzQxMTUwNGI5ZDAxNWY2MmU3MjNiOTA1ODAzNWI3ZDVlNTY3OGJiYjMwMTYz
YTVlODZoc2VxdWVuY2UBb3RyYW5zYWN0aW9uUm9vdHhHc2hhMjU2LWVhNTNmYzI3NDcwNTcwODJiNmM3NWQ1NGUyMGZlMjIwZGMw
MGE1YTI4OTM1ZGI0MGZiZDcwMGZmYzdhNmY3YzlndmVyc2lvbgFldmlld3OhZ2xleGljYWx4R3NoYTI1Ni1lYTQ5MjA1NDFmNzlm
ZjFkMWRmOWQ2ZWEwNWY2NDQ2MzIzN2ZkYmQyM2M4ODhlZDMyODY4MTMyMzg3MjRlYTk2",
    );
    assert!(inspect_knowledge_image(&image).is_err());
}

#[test]
fn old_reader_rejects_flagged_required_segment_with_changed_payload() {
    let image = decode_base64(include_str!("../../../conformance/v5/knowledge-image-v5.fixture.base64"));
    let mut mutated = image.clone();
    let offset = 16 + 128 * 2;
    mutated[offset + 6] = 1;
    mutated[offset + 7] = 0;
    mutated[offset + 48] ^= 1;
    assert!(inspect_knowledge_image(&mutated).is_err());
}

fn decode_base64(value: &str) -> Vec<u8> {
    let mut output = Vec::new();
    let mut accumulator = 0u32;
    let mut bits = 0u8;
    for byte in value.bytes().filter(|byte| !byte.is_ascii_whitespace()) {
        if byte == b'=' { break; }
        let digit = match byte {
            b'A'..=b'Z' => byte - b'A',
            b'a'..=b'z' => byte - b'a' + 26,
            b'0'..=b'9' => byte - b'0' + 52,
            b'+' => 62,
            b'/' => 63,
            _ => continue,
        } as u32;
        accumulator = (accumulator << 6) | digit;
        bits += 6;
        if bits >= 8 {
            bits -= 8;
            output.push((accumulator >> bits) as u8);
            accumulator &= (1u32 << bits) - 1;
        }
    }
    output
}

#[test]
fn rejects_oversized_legacy_postings_count_before_allocation() {
    let meta = b"{\"version\":3,\"stats\":{\"docs\":0,\"blocks\":0,\"terms\":0,\"avgBlockLen\":0.0}}";
    let lexicon = b"[]";

    let mut bytes = Vec::new();
    push_section(&mut bytes, meta);
    push_section(&mut bytes, lexicon);
    bytes.extend_from_slice(&u32::MAX.to_le_bytes());

    let result = std::panic::catch_unwind(|| mount_pack_from_bytes(&bytes));
    assert!(result.is_ok(), "malformed postings count must not panic or abort");
    assert!(result.unwrap().is_err(), "truncated postings must be rejected");
}
