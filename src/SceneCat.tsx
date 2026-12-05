import "./SceneCat.css";

type SceneCatProps = {
  className?: string;
};

const TAIL_PATH =
  "M46.5 49.2C55.5 50 63.8 44.5 65.2 35.2C65.9 30.8 63.2 27.5 60.2 28.2C57.6 28.8 56.8 31.4 57.8 33.8C58.6 35.8 57.6 39.2 54.6 41.6C52 43.7 48.8 44.6 45.8 44.3Z";
const BODY_PATH =
  "M19.5 46.5C19.5 38.5 25.2 34.5 34 34.5C42.8 34.5 48.5 38.5 48.5 46.5C48.5 53.5 43.2 57 34 57C24.8 57 19.5 53.5 19.5 46.5Z";
const HEAD_PATH =
  "M18.4 23.2C17.8 17.5 18.2 11.4 19.8 9.2C21.2 7.3 23.8 8.8 27.4 13.2C31.6 12.2 36.4 12.2 40.6 13.2C44.2 8.8 46.8 7.3 48.2 9.2C49.8 11.4 50.2 17.5 49.6 23.2C51.4 27.4 50.2 32.8 46.4 35.6C43.1 38 38.9 39 34 39C29.1 39 24.9 38 21.6 35.6C17.8 32.8 16.6 27.4 18.4 23.2Z";

export function SceneCat({ className }: SceneCatProps) {
  const classes = ["scene-cat", className].filter(Boolean).join(" ");

  return (
    <svg
      className={classes}
      viewBox="0 0 72 62"
      aria-hidden="true"
      focusable="false"
    >
      <ellipse
        className="scene-cat-shadow"
        cx="34"
        cy="58.5"
        rx="18.5"
        ry="2.4"
      />
      <g className="scene-cat-tail-group">
        <path className="scene-cat-base" d={TAIL_PATH} />
        <path className="scene-cat-fur" d={TAIL_PATH} />
      </g>
      <path className="scene-cat-base" d={BODY_PATH} />
      <path className="scene-cat-fur scene-cat-body" d={BODY_PATH} />
      <ellipse
        className="scene-cat-belly"
        cx="34"
        cy="46.8"
        rx="7.6"
        ry="5.8"
      />
      <path
        className="scene-cat-paw"
        d="M24.2 51.6C23.3 54.8 24.6 58 27.7 58C30.6 58 31.8 55.6 31.5 52.3Z"
      />
      <path
        className="scene-cat-paw"
        d="M43.8 51.6C44.7 54.8 43.4 58 40.3 58C37.4 58 36.2 55.6 36.5 52.3Z"
      />
      <path className="scene-cat-toes" d="M27.7 57.8V55.8M40.3 57.8V55.8" />
      <path className="scene-cat-base" d={HEAD_PATH} />
      <path className="scene-cat-fur scene-cat-head" d={HEAD_PATH} />
      <path
        className="scene-cat-inner-ear"
        d="M21.1 12.6C22.2 11.7 24 12.8 25.6 15.2L21.1 17.7C20.5 15.6 20.5 13.4 21.1 12.6ZM46.9 12.6C45.8 11.7 44 12.8 42.4 15.2L46.9 17.7C47.5 15.6 47.5 13.4 46.9 12.6Z"
      />
      <path
        className="scene-cat-stripe"
        d="M34 13.4V17.1M30.4 14.2L31.2 17.1M37.6 14.2L36.8 17.1"
      />
      <ellipse
        className="scene-cat-blush"
        cx="22.6"
        cy="29.8"
        rx="2.4"
        ry="1.2"
      />
      <ellipse
        className="scene-cat-blush"
        cx="45.4"
        cy="29.8"
        rx="2.4"
        ry="1.2"
      />
      <g className="scene-cat-eyes">
        <ellipse
          className="scene-cat-eye"
          cx="27.5"
          cy="25.8"
          rx="2.1"
          ry="2.35"
        />
        <ellipse
          className="scene-cat-eye"
          cx="40.5"
          cy="25.8"
          rx="2.1"
          ry="2.35"
        />
        <circle
          className="scene-cat-eye-shine"
          cx="26.75"
          cy="24.85"
          r="0.75"
        />
        <circle
          className="scene-cat-eye-shine"
          cx="39.75"
          cy="24.85"
          r="0.75"
        />
      </g>
      <path
        className="scene-cat-nose"
        d="M32.4 28.5C32.4 27.9 35.6 27.9 35.6 28.5C35.6 29.2 34.6 30.1 34 30.1C33.4 30.1 32.4 29.2 32.4 28.5Z"
      />
      <path
        className="scene-cat-face"
        d="M34 30.1V31.6C34 33 32.4 33.7 31.1 33.1M34 31.6C34 33 35.6 33.7 36.9 33.1"
      />
      <path
        className="scene-cat-whisker"
        d="M21.4 28.7L13.8 27.7M21.7 31.5L14.3 32.7M46.6 28.7L54.2 27.7M46.3 31.5L53.7 32.7"
      />
    </svg>
  );
}
