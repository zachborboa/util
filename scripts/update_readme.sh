#!/usr/bin/env bash

root="$(dirname $(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd))/"
cd "${root}"

# Render a heading and description for each manifest path read from stdin.
describe_manifests() {
    sort |
        xargs -n 1 -I {} php -r '$path = "{}"; $data = json_decode(file_get_contents($path)); echo "### " . $data->name . "\n\n" . $data->description . "\n\n";' \;
}

# Generate readme for extensions.
cd "extensions"
echo -e "## Extensions\n" > "README.md"
echo -e "$(find . -path "./archive" -prune -o -iname "manifest.json" -print | describe_manifests)" >> "README.md"
echo -e "\n## Archived extensions\n" >> "README.md"
echo -e "$(find "archive" -iname "manifest.json" | describe_manifests)" >> "README.md"
cd "${root}"

# Generate main readme.
readme="${root}/README.md"
echo -e "# Util\n" > "${readme}"
cat "extensions/README.md" >> "${readme}"
