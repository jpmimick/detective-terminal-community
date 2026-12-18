/* Community Preview: pinned single-case catalog, no service required. */
export const PUBLISHED_CASES=Object.freeze([
  {
    "id": "qr-001",
    "title": "The Quarry Road File",
    "description": "A complete text-first cold-case investigation. Read the archived evidence and build your reconstruction.",
    "version": 6,
    "access": "free",
    "priceSku": null,
    "achievement": {
      "id": "case_complete_qr-001",
      "label": "Quarry Road — Closed",
      "description": "Complete the Quarry Road reconstruction with supporting evidence.",
      "rewards": [
        {
          "id": "border_quarry_road",
          "type": "border",
          "label": "Quarry Road Field Frame"
        }
      ]
    },
    "fileRef": "qr-001.dtcase.json",
    "sha256": "801c74c351b438f232d9b4a1a328fe4ba10759ee42c67929c0da10fa5f6b3d3f",
    "estimatedMinutes": 20
  }
]);

export function casePackageURL(fileRef){
 if(typeof fileRef!=='string'||!/^[a-z][a-z0-9-]{1,45}\.dtcase\.json$/.test(fileRef))throw Error('Untrusted case package location');
 return './downloadable-cases/'+fileRef;
}
