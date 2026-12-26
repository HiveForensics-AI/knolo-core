<?php
declare(strict_types=1);

/**
 * Official PHP MCP SDK stdio client helper for a pinned local Knolo Knowledge Image.
 * Launches `@knolo/mcp@0.2.6` over stdio with fail-closed absolute config enforcement.
 */

function buildKnoloStdioCommand(string $knoloConfigPath): array
{
    if ($knoloConfigPath === '' || ($knoloConfigPath[0] !== '/' && !preg_match('/^[A-Za-z]:[\\\\\/]/', $knoloConfigPath))) {
        throw new InvalidArgumentException('knoloConfigPath must be an absolute path so @knolo/mcp fails closed.');
    }

    return [
        'command' => 'npx',
        'args' => ['-y', '@knolo/mcp@0.2.6', '--config', $knoloConfigPath],
    ];
}

function buildKnoloSearchRequest(int $id, string $imageId, string $query, int $limit = 3): string
{
    return json_encode([
        'jsonrpc' => '2.0',
        'id' => $id,
        'method' => 'tools/call',
        'params' => [
            'name' => 'knolo_search',
            'arguments' => [
                'imageId' => $imageId,
                'query' => $query,
                'limit' => $limit,
            ],
        ],
    ], JSON_THROW_ON_ERROR);
}
