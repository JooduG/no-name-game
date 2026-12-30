<script>
  import { format_sprite_code } from "./sprites.js";

  let { frames, active_id, on_select, on_paint, on_reset } = $props();

  let selected_char = $state("b");
  let is_painting = $state(false);
  let paint_char = $state("b");
  let copied = $state(false);

  const active_frame = $derived(frames.find((frame) => frame.id === active_id) || frames[0]);
  const palette_entries = $derived(Object.entries(active_frame.palette));

  $effect(() => {
    if (selected_char !== "." && !Object.hasOwn(active_frame.palette, selected_char)) {
      selected_char = Object.keys(active_frame.palette)[0];
    }
  });

  $effect(() => {
    function stop_painting() {
      is_painting = false;
    }

    window.addEventListener("pointerup", stop_painting);
    return () => {
      window.removeEventListener("pointerup", stop_painting);
    };
  });

  function start_paint(event, row, col) {
    event.preventDefault();
    paint_char = event.button === 2 ? "." : selected_char;
    is_painting = true;
    on_paint(active_frame.id, row, col, paint_char);
  }

  function continue_paint(row, col) {
    if (!is_painting) return;
    on_paint(active_frame.id, row, col, paint_char);
  }

  async function copy_as_text() {
    const code = format_sprite_code(active_frame.grid, active_frame.export_name);
    try {
      await navigator.clipboard.writeText(code);
      copied = true;
      setTimeout(() => {
        copied = false;
      }, 1500);
    } catch {
      copied = false;
    }
  }
</script>

<section class="editor" aria-label="Sprite editor">
  <div class="tabs" role="tablist" aria-label="Editable sprites">
    {#each frames as frame (frame.id)}
      <button
        type="button"
        role="tab"
        aria-selected={frame.id === active_frame.id}
        class={["tab", { active: frame.id === active_frame.id }]}
        onclick={() => {
          on_select(frame.id);
        }}
      >
        {frame.label}
      </button>
    {/each}
  </div>

  <div class="grid" role="group" aria-label="16 by 16 pixel sprite grid" oncontextmenu={(event) => event.preventDefault()}>
    {#each active_frame.grid as row_string, row_index (row_index)}
      {#each row_string.split("") as cell, col_index (col_index)}
        <button
          type="button"
          class="cell"
          aria-label={`Pixel ${col_index}, ${row_index}`}
          style={cell === "." ? "" : `background-color: ${active_frame.palette[cell]};`}
          onpointerdown={(event) => start_paint(event, row_index, col_index)}
          onpointerenter={() => continue_paint(row_index, col_index)}
        ></button>
      {/each}
    {/each}
  </div>

  <div class="palette" aria-label="Color palette">
    {#each palette_entries as [key, color] (key)}
      <button
        type="button"
        class={["swatch", { active: selected_char === key }]}
        style={`background-color: ${color};`}
        title={`Color ${key} (${color})`}
        onclick={() => {
          selected_char = key;
        }}
      >
        {key}
      </button>
    {/each}
    <button
      type="button"
      class={["swatch", "eraser", { active: selected_char === "." }]}
      title="Eraser (transparent .)"
      onclick={() => {
        selected_char = ".";
      }}
    >
      .
    </button>
  </div>

  <div class="actions">
    <button type="button" class="action" onclick={copy_as_text}>
      {copied ? "Copied!" : "Copy as text"}
    </button>
    <button
      type="button"
      class="action"
      onclick={() => {
        on_reset(active_frame.id);
      }}
    >
      Reset
    </button>
  </div>
</section>

<style>
  .editor {
    display: flex;
    flex-direction: column;
    gap: 12px;
    padding: 14px;
    border-radius: 6px;
    background: #181b24;
    border: 1px solid #2a303f;
  }

  .tabs {
    display: grid;
    grid-template-columns: repeat(5, 1fr);
    gap: 4px;
  }

  .tab {
    padding: 6px 4px;
    border: 1px solid #2a303f;
    border-radius: 4px;
    background: #1f2431;
    color: #9aa4ba;
    font-size: 11px;
    font-weight: 600;
    cursor: pointer;
  }

  .tab.active {
    background: #2f384d;
    border-color: #f6e05e;
    color: #f4f7fc;
  }

  .grid {
    display: grid;
    grid-template-columns: repeat(16, 20px);
    grid-template-rows: repeat(16, 20px);
    width: 320px;
    height: 320px;
    border: 1px solid #2a303f;
    background-image:
      linear-gradient(45deg, #222633 25%, transparent 25%), linear-gradient(-45deg, #222633 25%, transparent 25%),
      linear-gradient(45deg, transparent 75%, #222633 75%), linear-gradient(-45deg, transparent 75%, #222633 75%);
    background-size: 16px 16px;
    background-position:
      0 0,
      0 8px,
      8px -8px,
      -8px 0;
    background-color: #1a1d27;
    user-select: none;
    touch-action: none;
  }

  .cell {
    width: 20px;
    height: 20px;
    padding: 0;
    border: none;
    background: transparent;
    cursor: crosshair;
    box-shadow: inset 0 0 0 1px rgb(255 255 255 / 4%);
  }

  .cell:hover {
    box-shadow: inset 0 0 0 1px rgb(255 255 255 / 45%);
  }

  .palette {
    display: grid;
    grid-template-columns: repeat(6, 1fr);
    gap: 6px;
  }

  .swatch {
    height: 28px;
    border: 2px solid #2a303f;
    border-radius: 4px;
    color: #ffffff;
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: 12px;
    font-weight: 700;
    text-shadow: 0 1px 2px rgb(0 0 0 / 90%);
    cursor: pointer;
  }

  .swatch.eraser {
    background: #222633;
    color: #c8d0e0;
  }

  .swatch.active {
    border-color: #f6e05e;
    box-shadow: 0 0 0 1px #101218;
  }

  .actions {
    display: flex;
    gap: 8px;
  }

  .action {
    flex: 1;
    padding: 8px 10px;
    border: 1px solid #353c4f;
    border-radius: 4px;
    background: #232836;
    color: #e8ecf2;
    font-size: 13px;
    font-weight: 600;
    cursor: pointer;
  }

  .action:hover {
    background: #2d3447;
  }
</style>
