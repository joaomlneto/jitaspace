# EVE-KILL's spec leaves many path parameters undeclared: `/alliance/{id}` has
# an operation with no `id` parameter, which OpenAPI requires, and Kubb then
# generates a function that uses an `id` it never receives. Declare the missing
# ones as strings, the type the spec gives most of those it does declare.
.paths |= with_entries(
  .key as $path
  | .value[] |= (
      (.parameters // []) as $declared
      | [ $path
          | scan("\\{(\\w+)\\}")[0] as $name
          | select(any($declared[]; .in == "path" and .name == $name) | not)
          | { name: $name, in: "path", required: true, schema: { type: "string" } }
        ] as $missing
      | if $missing == [] then . else .parameters = $declared + $missing end
    )
)
