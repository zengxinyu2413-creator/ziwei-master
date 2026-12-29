"""Offline client check for public, aggregate C1 V2.2 receipt; no corpus input."""
import json
import sys
from pathlib import Path


def verify(d):
    if d['checked'] != 480 or sum(d['structures'].values()) != 464:
        raise ValueError('structure counts')
    for arm, expected in [('target', 4), ('near', 12)]:
        a = d['arms'][arm]
        if not (sum(a['ledger'].values()) == sum(a['fe'].values()) == a['segments'] == expected):
            raise ValueError('arm counts')
        if a['directional'] != sum(a['ledger'][k] for k in ('support','mixed','conflict')):
            raise ValueError('directional denominator')
    if d['arms']['target']['ledger']['unknown'] != 4 or d['arms']['near']['ledger']['not_applicable'] != 12:
        raise ValueError('receipt differs from run 52456299003')
    print('C1_RECEIPT_RECONCILED_NOT_IDENTIFIABLE')


if __name__ == '__main__':
    verify(json.loads(Path(sys.argv[1]).read_text()))
